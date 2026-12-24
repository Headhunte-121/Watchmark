// WATCHMARK TRACING DIRECTIVE:
// 1. Use tracing::instrument on all public commands/logic blocks.
// 2. Prefer structured logging: info!(action = "...", id = ?, "Message").
// 3. No raw println! allowed.

use rusqlite::params;
use serde_json::json;
use std::process::Stdio;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::process::{Child, Command};
use tokio_util::sync::CancellationToken;

use crate::db::get_db_connection;
use crate::error::AppError;
use crate::network::NETWORK_MANAGER;
use crate::play_meter::{PlayMeter, PlayState};
use rand::distributions::Alphanumeric;
use rand::Rng;
use std::net::TcpListener;
use std::collections::{HashSet, VecDeque};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, BufReader};

lazy_static::lazy_static! {
    /// PID of the VLC instance WatchMark is currently tracking.
    static ref ACTIVE_VLC: Mutex<Option<u32>> = Mutex::new(None);
    /// PIDs WatchMark closed on purpose (to start another episode). Their
    /// exit is expected and must not be reported as a crash.
    static ref REPLACED_VLC: Mutex<HashSet<u32>> = Mutex::new(HashSet::new());
    /// Serialises launches so a double click can't start two VLCs.
    static ref LAUNCH_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::new(());
    /// Cancelled when WatchMark is closing, so a running session is saved first.
    static ref CLOSING: CancellationToken = CancellationToken::new();
}

/// Sessions still being tracked, whose result isn't saved yet.
static OPEN_SESSIONS: AtomicUsize = AtomicUsize::new(0);

/// Waits until every session has been saved, but no longer than `limit`.
async fn wait_for_open_sessions(limit: Duration) {
    let deadline = std::time::Instant::now() + limit;
    while OPEN_SESSIONS.load(Ordering::SeqCst) > 0 && std::time::Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
}

/// Saves the progress of whatever is playing. Called when WatchMark closes;
/// VLC itself keeps running.
pub async fn finish_open_sessions() {
    CLOSING.cancel();
    wait_for_open_sessions(Duration::from_millis(1500)).await;
}

/// Counts a session as open until it's dropped.
struct OpenSession;

impl OpenSession {
    fn start() -> Self {
        OPEN_SESSIONS.fetch_add(1, Ordering::SeqCst);
        OpenSession
    }
}

impl Drop for OpenSession {
    fn drop(&mut self) {
        OPEN_SESSIONS.fetch_sub(1, Ordering::SeqCst);
    }
}

/// What an episode looked like before a session started, so a session that
/// turns out not to count can be undone.
#[derive(Clone, Debug)]
pub struct EpisodeBefore {
    pub status: String,
    pub last_position: i32,
}

/// How long a new VLC gets to bring up its HTTP interface. Cold starts on a
/// slow disk can take several seconds.
const VLC_STARTUP_GRACE: Duration = Duration::from_secs(15);
/// How often VLC is asked what it's doing. Pauses and jumps are measured this
/// precisely.
const POLL_INTERVAL: Duration = Duration::from_secs(1);
/// Longest time between saves while playing, so a crash loses little.
const SAVE_INTERVAL: Duration = Duration::from_secs(60);
/// VLC can be busy for a moment, for example on a slow drive. After this long
/// without an answer it's considered gone.
const VLC_SILENCE_LIMIT: Duration = Duration::from_secs(15);
/// Lines of VLC's own log kept for diagnostics.
const VLC_LOG_TAIL: usize = 40;

/// Connection details for one VLC session.
#[derive(Clone)]
pub struct VlcEndpoint {
    pub port: u16,
    pub password: String,
}

/// Keeps the last lines VLC printed, so a failed launch can be diagnosed
/// from WatchMark.log. VLC routinely prints harmless "error" lines (for
/// example about an audio track), so these lines are never used to decide
/// whether a launch worked.
fn collect_vlc_log(stderr: tokio::process::ChildStderr) -> Arc<Mutex<VecDeque<String>>> {
    let tail = Arc::new(Mutex::new(VecDeque::with_capacity(VLC_LOG_TAIL)));
    let sink = tail.clone();
    tokio::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if let Ok(mut buf) = sink.lock() {
                if buf.len() == VLC_LOG_TAIL {
                    buf.pop_front();
                }
                buf.push_back(line);
            }
        }
    });
    tail
}

fn log_tail(tail: &Arc<Mutex<VecDeque<String>>>) -> String {
    tail.lock()
        .map(|b| b.iter().cloned().collect::<Vec<_>>().join("\n"))
        .unwrap_or_default()
}

#[derive(Clone, serde::Serialize)]
struct RefreshPayload {
    message: String,
}

pub async fn kill_active_vlc() {
    let pid_to_kill = {
        let mut lock = ACTIVE_VLC.lock().unwrap();
        lock.take()
    };

    if let Some(pid) = pid_to_kill {
        if let Ok(mut replaced) = REPLACED_VLC.lock() {
            replaced.insert(pid);
        }
        tracing::info!("[VLC] 🛑 Closing previous VLC instance (PID {}) to start another episode...", pid);
        #[cfg(unix)]
        {
            let _ = Command::new("kill")
                .arg("-9")
                .arg(pid.to_string())
                .status()
                .await;
        }
        #[cfg(windows)]
        {
            let _ = Command::new("taskkill")
                .arg("/F")
                .arg("/PID")
                .arg(pid.to_string())
                .status()
                .await;
        }
    }
}

pub fn play_in_vlc(vlc_path: &str, file_path: &str, start_time: i32) -> Result<(Child, VlcEndpoint), AppError> {
    // Generate a secure 16-character alphanumeric password
    let password: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(16)
        .map(char::from)
        .collect();

    // Perform a socket probe to find a free port between 8080 and 8090
    let mut port = 8080;
    loop {
        if TcpListener::bind(("127.0.0.1", port)).is_ok() {
            break;
        }
        port += 1;
        if port > 8090 {
            return Err(AppError::Custom(
                "Could not find a free port for VLC HTTP interface.".to_string(),
            ));
        }
    }

    // Determine path based on OS logic (Verbatim for Windows)
    #[cfg(windows)]
    let safe_file_path = if file_path.starts_with(r"\\?\") {
        // The ? gets URI-encoded by VLC and breaks playback.
        // Strip the verbatim prefix for VLC compatibility.
        file_path[4..].to_string()
    } else {
        file_path.to_string()
    };

    #[cfg(unix)]
    let safe_file_path = file_path.to_string();

    // Verify existence immediately before spawning to prevent ghost spawns
    if !std::path::Path::new(file_path).exists() {
        tracing::error!("[VLC] 🚨 File not found right before spawn: {}", file_path);
        return Err(AppError::Custom("FILE_NOT_FOUND".to_string()));
    }

    #[allow(unused_mut)]
    let mut std_cmd = std::process::Command::new(vlc_path);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW = 0x08000000
        std_cmd.creation_flags(0x08000000);
    }

    let mut cmd = Command::from(std_cmd);

    // stderr is kept for diagnostics only (see collect_vlc_log).
    cmd.stdout(Stdio::null()).stderr(Stdio::piped());

    cmd.arg(&safe_file_path)
        .arg("--extraintf=http")
        .arg(format!("--http-port={}", port))
        .arg("--http-host=127.0.0.1");

    cmd.arg(format!("--http-password={}", password));

    if start_time > 0 {
        // End-of-Stream safety buffer
        // Let's get the file duration if possible, or assume it's fine for now.
        // Actually, we pass start_time. If we know the runtime, we could bound it.
        // As a simple safety measure based on prompt: "If last_position is within 5 seconds of the video's total duration... backend forces the --start-time to 0"
        // Since we don't have total duration here directly easily without another DB call,
        // we should either do the DB call or trust that `last_position` is already sanitized.
        // The DB call was done elsewhere, but let's do a quick DB check here.
        let mut final_start_time = start_time;
        if let Ok(conn) = crate::db::get_db_connection() {
            if let Ok(mut stmt) = conn.prepare("SELECT runtime FROM Episodes WHERE id = (SELECT episode_id FROM Local_Files WHERE file_path = ? LIMIT 1)") {
                if let Ok(mut rows) = stmt.query(rusqlite::params![file_path]) {
                    if let Ok(Some(row)) = rows.next() {
                        let runtime_mins: i32 = row.get(0).unwrap_or(0);
                        let runtime_secs = runtime_mins * 60;
                        if runtime_secs > 0 && start_time >= (runtime_secs - 5) {
                            final_start_time = 0;
                        }
                    }
                }
            }
        }
        if final_start_time > 0 {
            cmd.arg(format!("--start-time={}", final_start_time));
        }
    }

    let child = cmd
        .spawn()
        .map_err(|e| AppError::Custom(format!("Failed to start VLC: {}", e)))?;
    Ok((child, VlcEndpoint { port, password }))
}

#[derive(serde::Deserialize)]
pub struct VlcStatus {
    pub length: Option<f64>,
    pub time: Option<f64>,
    pub state: Option<String>,
    /// 0 to 1, more precise than `time`, which is in whole seconds.
    pub position: Option<f64>,
    /// Playback speed, 1 is normal.
    pub rate: Option<f64>,
}

pub async fn get_vlc_status(endpoint: &VlcEndpoint) -> Option<VlcStatus> {
    if let Ok(res) = NETWORK_MANAGER
        .local_client
        .get(&format!("http://127.0.0.1:{}/requests/status.json", endpoint.port))
        .timeout(Duration::from_secs(1))
        .basic_auth("", Some(&endpoint.password))
        .send()
        .await
    {
        if let Ok(json) = res.json::<VlcStatus>().await {
            return Some(json);
        }
    }
    None
}

pub async fn vlc_heartbeat(
    proc: &mut Child,
    endpoint: VlcEndpoint,
    vlc_log: Arc<Mutex<VecDeque<String>>>,
    episode_id: i32,
    history_id: i64,
    before: EpisodeBefore,
    app_handle: AppHandle,
) {
    let pid = proc.id();
    let mut ever_connected = false;
    let mut warned_untracked = false;
    let mut reported_zero_length = false;
    tracing::info!("[VLC] 💓 Establishing VLC Heartbeat connection...");
    let mut high_water_mark: f64 = 0.0;
    let mut last_time_seconds: f64 = 0.0;
    let mut pause_count: i32 = 0;
    let mut was_paused: bool = false;
    let mut last_answer = std::time::Instant::now();

    // Session Snapshot for frontend sync
    // Not actually used by frontend yet but maintains state
    let mut session_snapshot_time: f64 = 0.0;
    let mut last_length: f64 = 0.0;
    let mut meter = PlayMeter::default();
    let mut last_length_check: Option<std::time::Instant> = None;

    // Track state for throttling writes
    let mut last_written_time_seconds: f64 = 0.0;
    let mut last_flush_time = std::time::Instant::now();

    let mut interval = tokio::time::interval(Duration::from_secs(5));
    // The first tick completes immediately, we skip it so we wait 5s first.
    interval.tick().await;

    // Fetch the stored runtime in minutes
    let mut stored_runtime_minutes = 0.0;
    if let Ok(conn) = get_db_connection() {
        if let Ok(mut stmt) = conn.prepare("SELECT runtime FROM Episodes WHERE id=?") {
            if let Ok(mut rows) = stmt.query(params![episode_id]) {
                if let Ok(Some(row)) = rows.next() {
                    let runtime: i32 = row.get(0).unwrap_or(0);
                    stored_runtime_minutes = runtime as f64;
                }
            }
        }
    }

    // "Auto-complete Threshold" in Settings: how much counts as watched.
    let watched_threshold = app_handle
        .state::<crate::commands::AppState>()
        .settings
        .read()
        .map(|s| s.auto_complete_threshold.clamp(1, 100) as f64 / 100.0)
        .unwrap_or(0.90);

    let mut has_overridden_runtime = false;

    let mut is_initial_probe = true;
    let probe_start = std::time::Instant::now();
    let mut in_high_res_mode = false;
    let mut high_res_end_time = std::time::Instant::now();

    let mut length_averaging_buffer: Vec<f64> = Vec::new();
    let mut stable_state_time = std::time::Instant::now();

    loop {
        let tick_duration = if is_initial_probe {
            Duration::from_millis(200)
        } else if in_high_res_mode {
            Duration::from_millis(500)
        } else {
            POLL_INTERVAL
        };

        if in_high_res_mode && std::time::Instant::now() > high_res_end_time {
            in_high_res_mode = false;
        }

        tokio::select! {
            _ = tokio::time::sleep(tick_duration) => {
                if is_initial_probe && probe_start.elapsed() > VLC_STARTUP_GRACE {
                    is_initial_probe = false;
                }

                if let Some(status) = get_vlc_status(&endpoint).await {
                    if !ever_connected {
                        tracing::info!("[VLC] ✅ VLC interface answered after {} ms", probe_start.elapsed().as_millis());
                    }
                    ever_connected = true;
                    is_initial_probe = false;
                    last_answer = std::time::Instant::now();

                    let length = status.length.unwrap_or(0.0);
                    let raw_time = status.time;

                    // Negative time and garbage data filtration
                    let current_state_str = status.state.as_deref().unwrap_or("").to_lowercase();
                    let is_stopped_state = current_state_str == "stopped";

                    let time = match raw_time {
                        Some(t) if t >= 0.0 => {
                            if is_stopped_state && t < 1.0 && session_snapshot_time > 1.0 {
                                // VLC reset its internal clock to 0 because playback stopped/finished natively.
                                // We keep the previous snapshot to prevent Zero-Second Reset triggering erroneously.
                                session_snapshot_time
                            } else if length > 0.0 && t > length {
                                session_snapshot_time // Overflow, discard and keep previous
                            } else {
                                t
                            }
                        },
                        _ => session_snapshot_time // Negative or missing node, discard and keep previous
                    };

                    // High-frequency capture during rapid seeking
                    if (time - session_snapshot_time).abs() > 10.0 && !is_initial_probe {
                        in_high_res_mode = true;
                        high_res_end_time = std::time::Instant::now() + Duration::from_secs(2);
                    }

                    session_snapshot_time = time;

                    let precise_time = match status.position {
                        Some(p) if length > 0.0 && (0.0..=1.0).contains(&p) => p * length,
                        _ => time,
                    };
                    meter.sample(
                        PlayState::from_vlc(&current_state_str),
                        precise_time,
                        status.rate.unwrap_or(1.0),
                        length,
                    );

                    // Sync with frontend state
                    if let Ok(mut live_time) = app_handle.state::<crate::commands::AppState>().live_playback_time.write() {
                        *live_time = session_snapshot_time;
                    }

                    // VLC can correct the length while it reads the file, so look a
                    // few seconds apart.
                    let length_check_due = last_length_check.map_or(true, |t| t.elapsed() >= Duration::from_secs(5));
                    if length > 0.0 && !has_overridden_runtime && length_check_due {
                        last_length_check = Some(std::time::Instant::now());
                        length_averaging_buffer.push(length);

                        if length_averaging_buffer.len() >= 3 {
                            // Check if consistent
                            let mut consistent = true;
                            let first_len = length_averaging_buffer[0];
                            for l in &length_averaging_buffer {
                                if (*l - first_len).abs() > 1.0 {
                                    consistent = false;
                                    break;
                                }
                            }

                            if consistent {
                                let length_minutes = (first_len / 60.0).round();
                                if (length_minutes - stored_runtime_minutes).abs() > 2.0 {
                                    tracing::info!("[VLC] 🔄 Local file length ({:?}m) differs from TMDB ({:?}m). Overriding.", length_minutes, stored_runtime_minutes);
                                    if let Ok(conn) = get_db_connection() {
                                        let _ = conn.execute(
                                            "UPDATE Episodes SET runtime=? WHERE id=?",
                                            params![length_minutes as i32, episode_id],
                                        );
                                    }
                                    stored_runtime_minutes = length_minutes;
                                }
                                has_overridden_runtime = true;
                            } else {
                                // If inconsistent, clear buffer and try again
                                length_averaging_buffer.clear();
                            }
                        }
                    } else if length == 0.0
                        && !reported_zero_length
                        && probe_start.elapsed() > Duration::from_secs(5)
                    {
                        // Still no length 5s in: a live stream or a file without
                        // an index. (VLC always reports 0 for the first moments
                        // while it opens the file, so earlier polls don't count.)
                        reported_zero_length = true;
                        tracing::warn!("[VLC] ⚠️ VLC reported length 0. Activating fallback.");
                        let _ = app_handle.emit("vlc-livestream-fallback", json!({ "episode_id": episode_id }));
                    }

                    // At the end of a file VLC goes to "stopped" and reports no
                    // length, but keeps its window open. The episode is over, so
                    // save it now instead of whenever VLC is closed. A stop in the
                    // middle doesn't end the session: the user may press play again.
                    let reached_end = last_length > 0.0
                        && (session_snapshot_time >= last_length * watched_threshold
                            || last_length - session_snapshot_time <= 10.0);
                    if is_stopped_state && length <= 0.0 && reached_end {
                        tracing::info!("[VLC] 🏁 Reached the end of the file. Saving the session.");
                        break;
                    }

                    if length > 0.0 {
                        last_length = length;

                        // Math logic uses f64 clamping.
                        let mut pos = time / length;
                        if pos < 0.0 { pos = 0.0; }
                        if pos > 1.0 { pos = 1.0; }

                        if pos > high_water_mark {
                            high_water_mark = pos;
                        }

                        // Logical clamping based on stored runtime if available
                        let clamped_time = if stored_runtime_minutes > 0.0 {
                            let max_seconds = stored_runtime_minutes * 60.0;
                            if time > max_seconds {
                                max_seconds
                            } else {
                                time
                            }
                        } else {
                            time
                        };

                        let current_state = status.state.unwrap_or_default().to_lowercase();

                        let is_paused = current_state == "paused";
                        let is_stopped = current_state == "stopped";
                        let mut newly_paused = false;

                        let time_jumped = (clamped_time - last_written_time_seconds).abs() > 30.0;
                        let time_to_flush = last_flush_time.elapsed() >= SAVE_INTERVAL;

                        let state_changed = is_paused != was_paused;
                        let lockout_active = stable_state_time.elapsed() < std::time::Duration::from_millis(1000);

                        // Rapid "Spam-Click" State Debouncing
                        if state_changed && !lockout_active {
                            stable_state_time = std::time::Instant::now();
                            was_paused = is_paused;
                            if is_paused {
                                pause_count += 1;
                                newly_paused = true;
                            }
                        }

                        let should_commit = newly_paused || time_jumped || time_to_flush || is_stopped;

                        last_time_seconds = clamped_time;

                        if should_commit {
                            last_written_time_seconds = clamped_time;
                            last_flush_time = std::time::Instant::now();

                            if let Ok(mut conn) = get_db_connection() {
                                let _ = conn.execute(
                                    "UPDATE Episodes SET last_position=? WHERE id=?",
                                    params![last_time_seconds as i32, episode_id],
                                );
                                let _ = conn.execute(
                                    "UPDATE History SET completion_ratio=?, pause_count=? WHERE id=?",
                                    params![high_water_mark, pause_count, history_id],
                                );
                                if let Err(e) = meter.save(&mut conn, history_id) {
                                    tracing::warn!("[VLC] Couldn't save the measurements of play {}: {}", history_id, e);
                                }
                            }
                        }

                        if is_stopped {
                            // "Session Closure" protocol
                            tracing::info!("[VLC] 🛑 VLC reported 'stopped' state. Committing and ending session.");
                            break;
                        }
                    }
                } else if ever_connected {
                    if last_answer.elapsed() >= VLC_SILENCE_LIMIT {
                        // Assume VLC has crashed or disconnected
                        tracing::warn!("[VLC] ⚠️ No answer from VLC for {}s. Assuming disconnect.", VLC_SILENCE_LIMIT.as_secs());
                        break;
                    }
                } else if !is_initial_probe && !warned_untracked {
                    // VLC is running but its interface never came up (for
                    // example the HTTP module is disabled). Keep the session
                    // open until VLC exits, but tell the user.
                    warned_untracked = true;
                    tracing::warn!(
                        "[VLC] ⚠️ VLC interface didn't answer within {}s; progress can't be tracked. VLC log:\n{}",
                        VLC_STARTUP_GRACE.as_secs(),
                        log_tail(&vlc_log)
                    );
                    let _ = app_handle.emit("vlc-tracking-unavailable", serde_json::json!({ "episodeId": episode_id }));
                }
            }
            _ = CLOSING.cancelled() => {
                tracing::info!("[VLC] WatchMark is closing. Saving the running session.");
                break;
            }
            status = proc.wait() => {
                // VLC process has exited
                tracing::info!("[VLC] 🛑 VLC Process terminated with status: {:?}", status);
                let replaced = pid
                    .and_then(|id| REPLACED_VLC.lock().ok().map(|mut set| set.remove(&id)))
                    .unwrap_or(false);
                let failed = status.map(|s| !s.success()).unwrap_or(true);
                if replaced {
                    tracing::info!("[VLC] Previous episode closed to start another one.");
                } else if failed && !ever_connected {
                    tracing::error!("[VLC] 🚨 VLC exited before playback started. VLC log:\n{}", log_tail(&vlc_log));
                    let _ = app_handle.emit("vlc-launch-failed", serde_json::json!({
                        "episodeId": episode_id,
                        "message": "VLC closed before playback started. Check that the file plays in VLC on its own."
                    }));
                } else if failed {
                    let _ = app_handle.emit("vlc-crashed", serde_json::json!({
                        "message": "Playback Interrupted"
                    }));
                }
                break;
            }
        }
    }

    meter.finish();

    if let Ok(mut conn) = get_db_connection() {
        if let Err(e) = meter.save(&mut conn, history_id) {
            tracing::warn!("[VLC] Couldn't save the measurements of play {}: {}", history_id, e);
        }

        // Retrieve final runtime in case it wasn't fetched earlier or was updated
        let mut final_runtime_minutes = stored_runtime_minutes;
        if final_runtime_minutes == 0.0 {
            if let Ok(mut stmt) = conn.prepare("SELECT runtime FROM Episodes WHERE id=?") {
                if let Ok(mut rows) = stmt.query(params![episode_id]) {
                    if let Ok(Some(row)) = rows.next() {
                        let runtime: i32 = row.get(0).unwrap_or(0);
                        final_runtime_minutes = runtime as f64;
                    }
                }
            }
        }

        let final_runtime_seconds = final_runtime_minutes * 60.0;

        let mut completion_threshold = watched_threshold;
        // Handling short-form media (clips) < 5 minutes
        if final_runtime_seconds > 0.0 && final_runtime_seconds < 300.0 {
            completion_threshold = completion_threshold.min((final_runtime_seconds - 30.0) / final_runtime_seconds);
        }

        // 4.13.4 Rapid Scrubbing/End-of-File Detection
        // If a user scrubs directly to the last 10 seconds of a file and VLC auto-closes or stops,
        // we compare the high_water_mark against the total length.
        // If the gap is less than 1% of the total length, it is treated as a 100% watch.
        let rapid_scrubbing_condition = if final_runtime_seconds > 0.0 {
            (1.0 - high_water_mark) < 0.01 && (final_runtime_seconds - last_time_seconds) <= 10.0
        } else {
            false
        };

        // 4.13.3 Scrubbing Guard Logic:
        // "Completion is only committed if the final state of the player before closing was above the threshold."
        let final_state_ratio = if final_runtime_seconds > 0.0 {
            last_time_seconds / final_runtime_seconds
        } else {
            0.0
        };

        let is_completed = final_state_ratio >= completion_threshold || rapid_scrubbing_condition;

        // 4.17 Minimum Threshold Safety (The "Oops" Guard)
        // 5% engagement floor.
        // For short media < 5 mins, 10-second rule.
        let is_engaged = if final_runtime_seconds > 0.0 && final_runtime_seconds < 300.0 {
            high_water_mark * final_runtime_seconds >= 10.0
        } else {
            // >= 5%
            high_water_mark >= 0.05
        };

        let emitted_status: String;

        if is_completed {
            tracing::info!(
                "[BACKEND] 🧠 Math evaluated > threshold watched. Marking episode 'Completed'."
            );
            let _ = conn.execute(
                "UPDATE Episodes SET watch_count = watch_count + 1, status = 'Completed', last_position = 0 WHERE id = ?",
                params![episode_id],
            );
            let _ = conn.execute(
                "UPDATE History SET completion_ratio=1.0, pause_count=? WHERE id=?",
                params![pause_count, history_id],
            );
            emitted_status = "Completed".to_string();
        } else if is_engaged && last_time_seconds > 1.0 {
            tracing::info!(
                "[BACKEND] 🧠 Math evaluated <90% watched. Saving pause state as 'Watching'."
            );
            let _ = conn.execute(
                // Rewatching a finished episode keeps it watched, but remembers the place.
                "UPDATE Episodes SET status = CASE WHEN status = 'Completed' THEN status ELSE 'Watching' END,
                        last_position = ? WHERE id = ?",
                params![last_time_seconds as i32, episode_id],
            );
            let _ = conn.execute(
                "UPDATE History SET completion_ratio=?, pause_count=? WHERE id=?",
                params![high_water_mark, pause_count, history_id],
            );
            emitted_status = "Watching".to_string();
        } else {
            tracing::info!("[BACKEND] 🧠 Session abandoned or 0s seek. Handling Oops Guard and Clean State logic.");

            // 4.14.4 Zero-Second Reset Mechanism
            // Seeking back to the very beginning before closing, after having been
            // further in, is a deliberate "start over": the episode becomes
            // unwatched again unless it was already completed.
            let went_back_to_start =
                (high_water_mark * final_runtime_seconds) > 5.0 && last_time_seconds <= 1.0;

            // 4.17.1 Otherwise too little was watched to count. Starting the
            // session set the status, and the heartbeat may have saved a position,
            // so put back what was there before.
            let after = if before.status == "Completed" {
                EpisodeBefore { last_position: if went_back_to_start { 0 } else { before.last_position }, ..before }
            } else if went_back_to_start || before.last_position <= 1 {
                EpisodeBefore { status: "Unwatched".to_string(), last_position: 0 }
            } else {
                before
            };
            tracing::info!("[BACKEND] 🧠 Session doesn't count. Episode is '{}' at {}s.", after.status, after.last_position);
            let _ = conn.execute(
                "UPDATE Episodes SET status = ?, last_position = ? WHERE id = ?",
                params![after.status, after.last_position, episode_id],
            );

            // In both Oops guard and Zero-Second Reset, the session history row must be deleted
            // to keep the History table clean.
            let _ = conn.execute(
                "DELETE FROM History WHERE id=?",
                params![history_id],
            );

            emitted_status = "Ignored".to_string();
        }

        // The dashboard may have cached its totals while this was playing.
        if let Ok(mut cache) = app_handle.state::<crate::commands::AppState>().stats_cache.write() {
            *cache = None;
        }

        // 4.16.1 The vlc-session-ended Payload
        let mut media_id = 0;
        if let Ok(mut stmt) = conn.prepare("SELECT media_id FROM Episodes WHERE id=?") {
            if let Ok(mut rows) = stmt.query(params![episode_id]) {
                if let Ok(Some(row)) = rows.next() {
                    media_id = row.get(0).unwrap_or(0);
                }
            }
        }

        let _ = app_handle.emit(
            "vlc-session-ended",
            serde_json::json!({
                "mediaId": media_id,
                "episodeId": episode_id,
                "finalStatus": emitted_status
            }),
        );
    }

    // Emit old event to frontend to refresh
    let _ = app_handle.emit(
        "vlc-closed",
        RefreshPayload {
            message: "VLC closed, refresh UI".into(),
        },
    );
}

#[tauri::command]
pub async fn play_episode_cmd(
    app_handle: AppHandle,
    episode_id: i32,
    file_path: String,
    last_position: serde_json::Value,
    // The user chose to resume, whatever the Auto-Resume setting says.
    resume: Option<bool>,
    state: tauri::State<'_, crate::commands::AppState>,
) -> Result<(), AppError> {
    tracing::info!("[VLC] 🎬 Preparing to launch VLC player...");
    if let Ok(mut cache) = state.stats_cache.write() {
        *cache = None;
    }
    if state
        .is_maintenance_mode
        .load(std::sync::atomic::Ordering::SeqCst)
    {
        return Err(AppError::Custom(
            "System Busy: Maintenance mode is currently active.".to_string(),
        ));
    }

    let mut settings = crate::settings::load_settings().unwrap_or_default();
    if settings.vlc_path.is_empty() || dunce::canonicalize(&settings.vlc_path).is_err() {
        if let Ok(Some(detected)) = crate::commands::auto_detect_vlc() {
            tracing::info!("[VLC] Auto-detected VLC executable at: {}", detected);
            settings.vlc_path = detected;
            if let Ok(mut live) = state.settings.write() {
                live.vlc_path = settings.vlc_path.clone();
            }
            let _ = crate::settings::save_settings(&settings);
        } else {
            return Err(AppError::Custom(
                "VLC path not configured in Settings and could not be detected automatically. Please set VLC path in Settings.".to_string(),
            ));
        }
    }

    // Sanitize path inputs to avoid injection or panics
    let canonical_path = dunce::canonicalize(&file_path)
        .map_err(|_| AppError::Custom(format!("Invalid or non-existent path: {}", file_path)))?;

    let canonical_vlc = dunce::canonicalize(&settings.vlc_path).map_err(|_| {
        AppError::Custom(format!("Invalid VLC executable path configured in Settings: {}", settings.vlc_path))
    })?;

    let file_path = canonical_path.to_string_lossy().to_string();

    let raw_pos: i32 = match &last_position {
        serde_json::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                i as i32
            } else if let Some(f) = n.as_f64() {
                f.round() as i32
            } else {
                0
            }
        }
        serde_json::Value::String(s) => s.parse::<f64>().map(|f| f.round() as i32).unwrap_or(0),
        _ => 0,
    };
    let auto_resume = state.settings.read().map(|s| s.auto_resume).unwrap_or(true);
    let start_sec = if raw_pos > 0 && (auto_resume || resume == Some(true)) { raw_pos } else { 0 };

    // One launch at a time: a double click must not start two VLCs.
    let _launch_guard = LAUNCH_LOCK.lock().await;

    kill_active_vlc().await;
    // Let the previous episode save its progress before this one reads it.
    wait_for_open_sessions(Duration::from_millis(1500)).await;

    match play_in_vlc(&canonical_vlc.to_string_lossy(), &file_path, start_sec) {
        Ok((mut proc, endpoint)) => {
            // Return to the UI right away. Whether VLC actually came up is
            // decided in the heartbeat by its HTTP interface answering, not by
            // scanning VLC's log for the word "error" (it prints harmless ones).
            let vlc_log = match proc.stderr.take() {
                Some(stderr) => collect_vlc_log(stderr),
                None => Arc::new(Mutex::new(VecDeque::new())),
            };

            // From here until the heartbeat has saved it, the session is open.
            let open_session = OpenSession::start();
            let mut session_id = uuid::Uuid::new_v4().to_string();
            let start_dt_str = chrono::Utc::now().format("%Y-%m-%d %H:%M:%S").to_string();

            let (before, history_id) = {
                let conn = get_db_connection()?;

                let before = conn
                    .query_row(
                        "SELECT COALESCE(status, 'Unwatched'), COALESCE(last_position, 0) FROM Episodes WHERE id = ?",
                        params![episode_id],
                        |row| Ok(EpisodeBefore { status: row.get(0)?, last_position: row.get(1)? }),
                    )
                    .unwrap_or(EpisodeBefore { status: "Unwatched".to_string(), last_position: 0 });

                // Auto-binge detection logic
                let mut media_id = 0;
                let mut stmt = conn.prepare("SELECT media_id FROM Episodes WHERE id=?")?;
                let mut rows = stmt.query(params![episode_id])?;
                if let Some(row) = rows.next()? {
                    media_id = row.get(0).unwrap_or(0);
                }

                if media_id > 0 {
                    let mut hist_stmt = conn.prepare(
                        "SELECT h.session_id, h.timestamp, e.media_id
                     FROM History h
                     JOIN Episodes e ON h.episode_id = e.id
                     WHERE h.is_legacy=0
                     ORDER BY h.timestamp DESC LIMIT 1",
                    )?;

                    let mut rows = hist_stmt.query([])?;
                    if let Some(row) = rows.next()? {
                        let last_session_id: Option<String> = row.get(0).unwrap_or_default();
                        let last_timestamp: i64 = row.get(1).unwrap_or_default();
                        let last_media_id: i32 = row.get(2).unwrap_or_default();

                        if last_media_id == media_id {
                            let now = chrono::Utc::now().timestamp();
                            if now - last_timestamp < crate::commands::history_session_gap(&state) {
                                if let Some(sid) = last_session_id {
                                    if !sid.is_empty() {
                                        session_id = sid;
                                    }
                                }
                            }
                        }
                    }
                }

                let current_timestamp = chrono::Utc::now().timestamp();

                conn.execute(
                "INSERT INTO History (episode_id, timestamp, session_id, is_legacy, start_time, pause_count, completion_ratio)
                    VALUES (?, ?, ?, 0, ?, 0, 0.0)",
                params![episode_id, current_timestamp, session_id, start_dt_str],
            )?;
                let history_id = conn.last_insert_rowid();

                conn.execute(
                    "UPDATE Episodes SET status='Watching' WHERE id=? AND COALESCE(status, 'Unwatched') = 'Unwatched'",
                    params![episode_id],
                )?;
                (before, history_id)
            }; // `conn` dropped here

            let proc_id = proc.id();
            if let Some(pid) = proc_id {
                let mut lock = ACTIVE_VLC.lock().unwrap();
                *lock = Some(pid);
            }

            tokio::spawn(async move {
                vlc_heartbeat(&mut proc, endpoint, vlc_log, episode_id, history_id, before, app_handle).await;
                drop(open_session);

                // The session can end before VLC does, for example at the end of
                // the file. Keep the PID until VLC is really gone, so starting
                // another episode still closes this window.
                let _ = proc.wait().await;
                if let (Some(pid), Ok(mut replaced)) = (proc_id, REPLACED_VLC.lock()) {
                    replaced.remove(&pid);
                }

                // Clean up PID when process naturally exits, but only if it's OUR process
                if let Some(pid) = proc_id {
                    let mut lock = ACTIVE_VLC.lock().unwrap();
                    if *lock == Some(pid) {
                        *lock = None;
                    }
                }
            });

            Ok(())
        }
        Err(e) => Err(e),
    }
}
