// WATCHMARK TRACING DIRECTIVE:
// 1. Use tracing::instrument on all public commands/logic blocks.
// 2. Prefer structured logging: info!(action = "...", id = ?, "Message").
// 3. No raw println! allowed.

use base64::{engine::general_purpose, Engine as _};
use keyring::Entry;
use rusqlite::Result;
use std::fs;

use crate::db::get_app_data_dir;
use crate::models::Settings;

// Test builds use a separate credential so they can never read or overwrite
// the user's real TMDB key in Windows Credential Manager.
#[cfg(not(test))]
const KEYRING_SERVICE: &str = "WatchMark";
#[cfg(test)]
const KEYRING_SERVICE: &str = "WatchMark-Test";
const KEYRING_USER: &str = "TMDB_API_KEY";

/// Language for titles and descriptions, for code without access to the app state.
static METADATA_LANGUAGE: std::sync::RwLock<String> = std::sync::RwLock::new(String::new());

pub fn metadata_language() -> String {
    match METADATA_LANGUAGE.read() {
        Ok(language) if !language.is_empty() => language.clone(),
        _ => "en-US".to_string(),
    }
}

pub fn set_metadata_language(language: &str) {
    if let Ok(mut current) = METADATA_LANGUAGE.write() {
        *current = language.trim().to_string();
    }
}

fn get_keyring_entry() -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
}

pub fn load_settings() -> Result<Settings, String> {
    let default = Settings::default();

    let settings_file = get_app_data_dir().join("settings.json");
    if !settings_file.exists() {
        // Create the directory just in case it's missing.
        if let Err(e) = fs::create_dir_all(get_app_data_dir()) {
            return Err(format!("Could not create AppData directory: {}", e));
        }
        if let Err(e) = save_settings(&default) {
            return Err(format!(
                "Could not write default settings to disk: {}. Is the AppData directory read-only?",
                e
            ));
        }

        // Immediately re-read to verify disk I/O was successful
        if let Err(e) = fs::read_to_string(&settings_file) {
            return Err(format!("Disk write verification failed: {}", e));
        }

        let mut first_run_settings = default;
        if let Ok(env_key) = std::env::var("TMDB_API_KEY") {
            if !env_key.is_empty() {
                first_run_settings.tmdb_api_key = env_key;
            }
        }

        return Ok(first_run_settings);
    }

    let mut loaded_settings = default.clone();
    let mut needs_repair = false;

    match fs::read_to_string(&settings_file) {
        Ok(content) => {
            match serde_json::from_str::<Settings>(&content) {
                Ok(mut settings) => {
                    // Fix bounds if corrupted (Sanity Clamp)
                    if settings.width < 800 {
                        settings.width = 800;
                    }
                    if settings.height < 600 {
                        settings.height = 600;
                    }

                    // Recover API key
                    let mut found_key = false;

                    // First, try Environment Variable (for cloud testing)
                    if let Ok(env_key) = std::env::var("TMDB_API_KEY") {
                        if !env_key.is_empty() {
                            settings.tmdb_api_key = env_key;
                            found_key = true;
                        }
                    }

                    // Next, try Keyring
                    if !found_key {
                        if let Ok(entry) = get_keyring_entry() {
                            if let Ok(password) = entry.get_password() {
                                settings.tmdb_api_key = password;
                                found_key = true;
                            }
                        }
                    }

                    // Finally, fallback to obfuscated json
                    if !found_key && !settings.tmdb_api_key.is_empty() {
                        if let Ok(decoded) =
                            general_purpose::STANDARD.decode(&settings.tmdb_api_key)
                        {
                            if let Ok(decoded_str) = String::from_utf8(decoded) {
                                settings.tmdb_api_key = decoded_str;
                            } else {
                                settings.tmdb_api_key = String::new(); // Bad UTF8
                            }
                        } else {
                            // Assuming it was cleartext or un-decodable
                            // We don't overwrite it here because they might have pasted it in.
                        }
                    }

                    loaded_settings = settings;
                }
                Err(e) => {
                    tracing::warn!(action = "load_settings", error = %e, "Corrupted settings.json detected. Resetting to defaults.");
                    needs_repair = true;
                }
            }
        }
        Err(e) => {
            tracing::warn!(action = "load_settings", error = %e, "Failed to read settings.json. Resetting to defaults.");
            needs_repair = true;
        }
    }

    if needs_repair {
        // Keep the unreadable file, so nothing in it is lost for good.
        let _ = fs::copy(&settings_file, settings_file.with_extension("json.broken"));
        if let Err(e) = save_settings(&loaded_settings) {
            return Err(format!("Could not repair corrupted settings file: {}", e));
        }
    }

    Ok(loaded_settings)
}

pub fn save_settings(settings: &Settings) -> Result<(), String> {
    let settings_file = get_app_data_dir().join("settings.json");

    let mut key_stored_in_keyring = false;
    let mut is_env_var = false;

    // Check if the current key matches the environment variable exactly
    if let Ok(env_key) = std::env::var("TMDB_API_KEY") {
        if env_key == settings.tmdb_api_key && !settings.tmdb_api_key.is_empty() {
            is_env_var = true;
        }
    }

    // Attempt to store in Keyring only if it's not from the environment
    if !settings.tmdb_api_key.is_empty() {
        if !is_env_var {
            if let Ok(entry) = get_keyring_entry() {
                if entry.set_password(&settings.tmdb_api_key).is_ok() {
                    key_stored_in_keyring = true;
                }
            }
        }
    } else {
        // If empty, delete from keyring
        if let Ok(entry) = get_keyring_entry() {
            let _ = entry.delete_credential();
        }
        key_stored_in_keyring = true;
    }

    let mut settings_to_save = settings.clone();

    // If we successfully saved to keyring OR it is the environment variable, remove it from the JSON.
    // If keyring failed and it's not the environment variable, obfuscate it in the JSON.
    if key_stored_in_keyring || is_env_var {
        settings_to_save.tmdb_api_key = String::new();
    } else if !settings.tmdb_api_key.is_empty() {
        settings_to_save.tmdb_api_key = general_purpose::STANDARD.encode(&settings.tmdb_api_key);
    }

    let json = serde_json::to_string_pretty(&settings_to_save).map_err(|e| e.to_string())?;
    // Write a new file and swap it in, so a crash half-way can't leave a broken
    // settings.json, which would reset every setting.
    static SAVING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
    let new_file = settings_file.with_extension("json.new");
    let mut file = fs::File::create(&new_file).map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut file, json.as_bytes()).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())?;
    drop(file);
    fs::rename(&new_file, &settings_file).map_err(|e| e.to_string())
}
