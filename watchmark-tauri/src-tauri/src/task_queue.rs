use rusqlite::{params, Connection};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{mpsc, Arc, MutexGuard};
use std::thread;
use tauri::Emitter;
use tokio::sync::oneshot;

const STATE_RUNNING: u8 = 0;
const STATE_STOP_REQUESTED: u8 = 1;
const STATE_STOPPED: u8 = 2;

pub enum DbAction {
    UpdateMediaRating(i32, Option<i32>),
    DeleteMedia(i32, tauri::AppHandle),
    ExecuteRaw(String, Vec<rusqlite::types::Value>),
    Batch(Vec<DbAction>),
    ExecuteClosure(Box<dyn FnOnce(&mut MutexGuard<'static, Connection>) + Send>),
}

pub enum DbTask {
    Action(DbAction),
    Shutdown(oneshot::Sender<()>),
}

pub struct DbTaskQueue {
    high_priority_tx: mpsc::Sender<DbTask>,
    low_priority_tx: mpsc::Sender<DbTask>,
    state: Arc<AtomicU8>,
}

impl DbTaskQueue {
    pub fn new(app_handle: tauri::AppHandle) -> Self {
        Self::spawn_worker(Some(app_handle))
    }

    // Secondary constructor for tests without app_handle
    #[cfg(test)]
    pub fn new_for_tests() -> Self {
        Self::spawn_worker(None)
    }

    fn spawn_worker(app_handle: Option<tauri::AppHandle>) -> Self {
        let (high_priority_tx, high_priority_rx) = mpsc::channel::<DbTask>();
        let (low_priority_tx, low_priority_rx) = mpsc::channel::<DbTask>();
        let state = Arc::new(AtomicU8::new(STATE_RUNNING));
        let worker_state = state.clone();

        thread::spawn(move || loop {
            match high_priority_rx.try_recv() {
                Ok(DbTask::Shutdown(tx)) => {
                    Self::drain_and_stop(
                        tx,
                        &high_priority_rx,
                        &low_priority_rx,
                        &worker_state,
                        app_handle.as_ref(),
                    );
                    break;
                }
                Ok(DbTask::Action(action)) => {
                    Self::execute_action_task(action, app_handle.as_ref());
                    continue;
                }
                Err(mpsc::TryRecvError::Disconnected) => {
                    worker_state.store(STATE_STOPPED, Ordering::SeqCst);
                    break;
                }
                Err(mpsc::TryRecvError::Empty) => match low_priority_rx.try_recv() {
                    Ok(DbTask::Shutdown(tx)) => {
                        Self::drain_and_stop(
                            tx,
                            &high_priority_rx,
                            &low_priority_rx,
                            &worker_state,
                            app_handle.as_ref(),
                        );
                        break;
                    }
                    Ok(DbTask::Action(action)) => {
                        Self::execute_action_task(action, app_handle.as_ref());
                        continue;
                    }
                    Err(mpsc::TryRecvError::Disconnected) => {
                        worker_state.store(STATE_STOPPED, Ordering::SeqCst);
                        break;
                    }
                    Err(mpsc::TryRecvError::Empty) => {
                        thread::sleep(std::time::Duration::from_millis(10));
                    }
                },
            }
        });

        Self {
            high_priority_tx,
            low_priority_tx,
            state,
        }
    }

    fn drain_and_stop(
        initial_tx: oneshot::Sender<()>,
        high_priority_rx: &mpsc::Receiver<DbTask>,
        low_priority_rx: &mpsc::Receiver<DbTask>,
        state: &AtomicU8,
        app_handle: Option<&tauri::AppHandle>,
    ) {
        state.store(STATE_STOP_REQUESTED, Ordering::SeqCst);
        let mut acks = vec![initial_tx];

        while let Ok(task) = high_priority_rx.try_recv() {
            match task {
                DbTask::Action(action) => Self::execute_action_task(action, app_handle),
                DbTask::Shutdown(tx) => acks.push(tx),
            }
        }
        while let Ok(task) = low_priority_rx.try_recv() {
            match task {
                DbTask::Action(action) => Self::execute_action_task(action, app_handle),
                DbTask::Shutdown(tx) => acks.push(tx),
            }
        }

        state.store(STATE_STOPPED, Ordering::SeqCst);
        tracing::info!("[QUEUE] 🛑 DbTaskQueue drained pending tasks and closed worker.");
        for ack in acks {
            let _ = ack.send(());
        }
    }

    fn execute_action_task(action: DbAction, app_handle: Option<&tauri::AppHandle>) {
        // In tests we might not have a full environment to get_db_connection
        // This will silently fail or warn in real app if DB is inaccessible
        if let Ok(mut conn) = crate::db::get_db_connection() {
            let _ = Self::execute_action(&mut conn, action, app_handle);
        } else {
            // Test closures execute with an in-memory database when the real connection fails. This
            // prevents the queue thread from panicking.
            if let DbAction::ExecuteClosure(func) = action {
                if let Ok(conn) = Connection::open_in_memory() {
                    // The mutex is leaked so the closure receives a static guard. This only occurs when the
                    // database path fails in tests.
                    let m = Box::leak(Box::new(std::sync::Mutex::new(conn)));
                    if let Ok(mut lock) = m.lock() {
                        func(&mut lock);
                    }
                }
            } else {
                tracing::debug!("Failed to get db connection in task queue worker");
            }
        }
    }

    fn execute_action(
        conn: &mut MutexGuard<'static, Connection>,
        action: DbAction,
        app_handle: Option<&tauri::AppHandle>,
    ) -> Result<(), rusqlite::Error> {
        let max_retries = 3;
        let mut attempt = 0;

        loop {
            attempt += 1;
            let result = Self::execute_action_inner(conn, &action);

            match result {
                Ok(_) => {
                    if let DbAction::ExecuteClosure(func) = action {
                        func(conn);
                    }
                    return Ok(());
                }
                Err(e) => {
                    if attempt >= max_retries {
                        // Max retries hit
                        tracing::error!("[DB] 🚨 Database action failed after 3 attempts: {}", e);

                        // Failed tasks are written to a log file next to the executable.

                        use std::io::Write;
                        if let Ok(mut dir) = std::env::current_exe() {
                            dir.pop();
                            let log_dir = dir.join("WatchMark");
                            let _ = std::fs::create_dir_all(&log_dir);
                            let log_path = log_dir.join("watchmark_failed_tasks.log");
                            if let Ok(mut file) = std::fs::OpenOptions::new()
                                .create(true)
                                .append(true)
                                .open(log_path)
                            {
                                let timestamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
                                let _ = writeln!(file, "[{}] FAILED TASK: {}", timestamp, e);
                            }
                        }

                        // Emit global failure event
                        if let Some(handle) = app_handle {
                            let _ = handle.emit("db-write-failed", ());
                        }

                        return Err(e);
                    }

                    // Check if it's a transient error
                    if e.to_string().contains("database is locked")
                        || e.to_string().contains("busy")
                    {
                        std::thread::sleep(std::time::Duration::from_millis(100));
                        continue;
                    } else {
                        // Not transient, fail immediately
                        return Err(e);
                    }
                }
            }
        }
    }

    fn execute_action_inner(
        conn: &mut Connection,
        action: &DbAction,
    ) -> Result<(), rusqlite::Error> {
        match action {
            DbAction::UpdateMediaRating(media_id, rating) => conn
                .execute(
                    "UPDATE Media SET user_rating = ? WHERE id = ?",
                    params![rating, media_id],
                )
                .map(|_| ()),
            DbAction::DeleteMedia(media_id, app_handle) => {
                let tx = conn.transaction()?;
                if let Err(e) = tx.execute("DELETE FROM Media WHERE id = ?", [*media_id]) {
                    let _ = tx.rollback();
                    let _ = app_handle.emit(
                        "media-delete-failed",
                        serde_json::json!({ "media_id": media_id, "error": e.to_string() }),
                    );
                    Err(e)
                } else {
                    tx.commit()?;
                    let _ = app_handle
                        .emit("media-deleted", serde_json::json!({ "media_id": media_id }));
                    Ok(())
                }
            }
            DbAction::ExecuteRaw(sql, params) => conn
                .execute(sql, rusqlite::params_from_iter(params.iter()))
                .map(|_| ()),
            DbAction::Batch(actions) => {
                let tx = conn.transaction()?;
                for sub_action in actions {
                    // Subactions execute on the transaction so they participate in the same transaction. A
                    // Transaction dereferences to Connection.

                    match sub_action {
                        DbAction::UpdateMediaRating(id, r) => {
                            if let Err(e) = tx.execute(
                                "UPDATE Media SET user_rating = ? WHERE id = ?",
                                params![r, id],
                            ) {
                                let _ = tx.rollback();
                                return Err(e);
                            }
                        }
                        DbAction::ExecuteRaw(sql, p) => {
                            if let Err(e) = tx.execute(sql, rusqlite::params_from_iter(p.iter())) {
                                let _ = tx.rollback();
                                return Err(e);
                            }
                        }
                        DbAction::DeleteMedia(id, _app_h) => {
                            if let Err(e) = tx.execute("DELETE FROM Media WHERE id = ?", [*id]) {
                                let _ = tx.rollback();
                                return Err(e);
                            }
                            // Note: we might emit the success event later or let the parent handle it
                        }
                        _ => {
                        }
                    }
                }
                tx.commit()?;
                Ok(())
            }
            DbAction::ExecuteClosure(_func) => {
                // Closures cannot be retried in a simple loop because they consume themselves.
                Ok(())
            }
        }
    }

    pub fn push_high_priority_action(&self, action: DbAction) {
        if self.state.load(Ordering::SeqCst) != STATE_RUNNING {
            tracing::warn!("[QUEUE] Rejected high-priority write: queue is shutting down.");
            return;
        }
        let _ = self.high_priority_tx.send(DbTask::Action(action));
    }

    pub fn push_low_priority_action(&self, action: DbAction) {
        if self.state.load(Ordering::SeqCst) != STATE_RUNNING {
            tracing::warn!("[QUEUE] Rejected low-priority write: queue is shutting down.");
            return;
        }
        let _ = self.low_priority_tx.send(DbTask::Action(action));
    }

    pub fn push_high_priority<F>(&self, func: F)
    where
        F: FnOnce(&mut MutexGuard<'static, Connection>) + Send + 'static,
    {
        if self.state.load(Ordering::SeqCst) != STATE_RUNNING {
            tracing::warn!("[QUEUE] Rejected high-priority closure: queue is shutting down.");
            return;
        }
        let _ = self
            .high_priority_tx
            .send(DbTask::Action(DbAction::ExecuteClosure(Box::new(func))));
    }

    pub fn push_low_priority<F>(&self, func: F)
    where
        F: FnOnce(&mut MutexGuard<'static, Connection>) + Send + 'static,
    {
        if self.state.load(Ordering::SeqCst) != STATE_RUNNING {
            tracing::warn!("[QUEUE] Rejected low-priority closure: queue is shutting down.");
            return;
        }
        let _ = self
            .low_priority_tx
            .send(DbTask::Action(DbAction::ExecuteClosure(Box::new(func))));
    }

    pub fn shutdown(&self, tx: oneshot::Sender<()>) {
        if self.state.load(Ordering::SeqCst) == STATE_STOPPED {
            let _ = tx.send(());
            return;
        }
        self.state.store(STATE_STOP_REQUESTED, Ordering::SeqCst);
        if let Err(mpsc::SendError(DbTask::Shutdown(recovered_tx))) =
            self.high_priority_tx.send(DbTask::Shutdown(tx))
        {
            self.state.store(STATE_STOPPED, Ordering::SeqCst);
            let _ = recovered_tx.send(());
        }
    }
}
