use lazy_static::lazy_static;
use std::collections::HashMap;
use std::sync::RwLock;
use tracing_appender::non_blocking::WorkerGuard;
use tracing_appender::rolling;
use tracing_subscriber::{
    filter::EnvFilter, fmt, layer::SubscriberExt, reload, util::SubscriberInitExt,
};

use crate::db::get_app_data_dir;

/// Code in main.rs logs under the name of the crate itself.
const CRATE_NAME: &str = "watchmark_tauri";
const MAIN_MODULE: &str = "watchmark_tauri::main";

/// The modules whose log level can be set on its own in Settings.
pub const CORE_MODULES: &[&str] = &[
    MAIN_MODULE,
    "watchmark_tauri::db",
    "watchmark_tauri::scanner",
    "watchmark_tauri::tmdb",
    "watchmark_tauri::vlc",
    "watchmark_tauri::commands",
    "watchmark_tauri::settings",
    "watchmark_tauri::network",
    "watchmark_tauri::task_queue",
    "watchmark_tauri::backup",
    "watchmark_tauri::sanitizer",
    "watchmark_tauri::season_import",
    "watchmark_tauri::auto_updater",
    "watchmark_tauri::filesystem_guard",
];

lazy_static! {
    pub static ref LOG_MANAGER: RwLock<Option<LogManager>> = RwLock::new(None);
}

pub struct LogManager {
    reload_handle: reload::Handle<EnvFilter, tracing_subscriber::Registry>,
    _worker_guard: WorkerGuard, // Must be kept alive to flush logs
}

impl LogManager {
    pub fn update_filter(&self, filter_string: &str) -> Result<(), String> {
        let new_filter = EnvFilter::try_new(filter_string)
            .map_err(|e| format!("Invalid log filter '{}': {}", filter_string, e))?;
        self.reload_handle
            .reload(new_filter)
            .map_err(|e| format!("Failed to reload tracing filter: {}", e))?;
        Ok(())
    }
}

pub fn init_tracing(global_level: &str, module_logs: &HashMap<String, String>) {
    let app_dir = get_app_data_dir();

    // Set up file appender for WatchMark.log
    let file_appender = rolling::never(app_dir, "WatchMark.log");
    let (non_blocking, guard) = tracing_appender::non_blocking(file_appender);

    let filter_string = build_filter_string(global_level, module_logs);

    let filter = EnvFilter::try_new(&filter_string).unwrap_or_else(|_| EnvFilter::new("info"));

    let (reload_filter, reload_handle) = reload::Layer::new(filter);

    let span_events = fmt::format::FmtSpan::CLOSE;

    let subscriber = tracing_subscriber::registry()
        .with(reload_filter)
        .with(
            fmt::layer()
                .with_writer(std::io::stdout)
                .with_target(false) // Hide target (e.g. watchmark_tauri::commands)
                .with_thread_ids(false)
                .with_thread_names(false)
                .without_time() // Make it read like a script without timestamps
                .with_file(false)
                .with_line_number(false)
                .compact(), // Cleaner English-focused terminal output
        )
        .with(
            fmt::layer()
                .with_writer(non_blocking)
                .with_target(true)
                .with_ansi(false)
                .with_thread_ids(true)
                .with_thread_names(true)
                .with_span_events(span_events), // Keep full detailed metrics for file logging
        );

    // If this fails, it might mean another subscriber was already set. We can ignore in tests,
    // but in production it should succeed.
    let _ = subscriber.try_init();

    let mut manager = LOG_MANAGER.write().unwrap();
    *manager = Some(LogManager {
        reload_handle,
        _worker_guard: guard,
    });

    tracing::info!(action = "init_tracing", filter = %filter_string, "Dynamic Tracing Engine initialized.");
}

pub fn build_filter_string(global_level: &str, module_logs: &HashMap<String, String>) -> String {
    let mut directives = Vec::new();

    // Default catch-all
    let g_level = match global_level.to_lowercase().as_str() {
        "debug" | "info" | "warn" | "error" | "trace" | "off" => global_level.to_lowercase(),
        _ => "info".to_string(),
    };

    // Name every module, so that a level chosen for main.rs, which is set on the crate
    // itself, doesn't carry over to the others.
    directives.push(format!("{}={}", CRATE_NAME, g_level));
    for module in CORE_MODULES.iter().filter(|m| **m != MAIN_MODULE) {
        directives.push(format!("{}={}", module, g_level));
    }

    // As a fallback for any other uncaught internal modules, we also set the global default
    directives.push(format!("{}", g_level));

    // Silence reqwest, html5ever, rustls, etc. by default unless specified
    directives.push("reqwest=warn".to_string());
    directives.push("hyper=warn".to_string());
    directives.push("rustls=warn".to_string());

    // Merge explicitly provided module logs
    for (module, level) in module_logs {
        let level_lower = level.to_lowercase();
        if ["off", "error", "warn", "info", "debug", "trace"].contains(&level_lower.as_str()) {
            let target = if module == MAIN_MODULE { CRATE_NAME } else { module.as_str() };
            directives.push(format!("{}={}", target, level_lower));
        }
    }

    directives.join(",")
}

pub fn set_levels(global_level: &str, module_logs: &HashMap<String, String>) -> Result<(), String> {
    let filter_string = build_filter_string(global_level, module_logs);

    if let Some(manager) = LOG_MANAGER.read().unwrap().as_ref() {
        manager.update_filter(&filter_string)?;
        tracing::info!(action = "set_levels", filter = %filter_string, "Tracing filter dynamically updated.");
        Ok(())
    } else {
        Err("Tracing engine not initialized".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_filter_string() {
        let mut modules = HashMap::new();
        modules.insert("watchmark_tauri::db".to_string(), "debug".to_string());

        let filter = build_filter_string("info", &modules);
        assert!(filter.contains("watchmark_tauri=info"));
        assert!(filter.contains("info"));
        assert!(filter.contains("watchmark_tauri::db=debug"));
    }
}
