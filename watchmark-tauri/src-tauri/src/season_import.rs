// WATCHMARK TRACING DIRECTIVE:
// 1. Use tracing::instrument on all public commands/logic blocks.
// 2. Prefer structured logging: info!(action = "...", id = ?, "Message").
// 3. No raw println! allowed.

//! Downloads the seasons of a show from TMDB and stores their episodes.

use chrono::NaiveDate;
use rusqlite::params;
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio_util::sync::CancellationToken;

use crate::commands::{check_rate_limit, AppState};
use crate::db::get_db_connection;
use crate::error::AppError;

/// Tries per season before it's reported as missing.
const MAX_ATTEMPTS: u32 = 3;
const MAX_OVERVIEW_CHARS: usize = 10_000;

/// What a new episode starts with. Existing episodes keep their own values.
#[derive(Clone, Copy)]
pub struct EpisodeDefaults {
    pub status: &'static str,
    pub watch_count: i32,
    /// Used when TMDB has no runtime for the episode.
    pub runtime: i32,
}

pub struct SavedSeason {
    pub episodes: usize,
    /// Episode id and TMDB path of each episode image.
    stills: Vec<(i32, String)>,
}

pub struct SeasonImport<'a> {
    pub app: &'a AppHandle,
    pub api_key: &'a str,
    pub media_id: i32,
    pub tmdb_id: &'a str,
    pub defaults: EpisodeDefaults,
    pub high_performance_mode: bool,
    pub token: &'a CancellationToken,
}

impl SeasonImport<'_> {
    /// Imports every season in `seasons` (TMDB's list) and returns the numbers
    /// of those that couldn't be downloaded or saved.
    pub async fn run(&self, seasons: &[Value]) -> Vec<i64> {
        let mut missing = Vec::new();
        for (index, season) in seasons.iter().enumerate() {
            let Some(number) = season["season_number"].as_i64().filter(|n| *n >= 0) else {
                continue;
            };
            if self.token.is_cancelled() {
                tracing::info!("[IPC: CANCEL] 🛑 Fetch loop cancelled for media_id {}", self.media_id);
                break;
            }
            if index > 0 {
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
            self.report_progress(index + 1, seasons.len());

            match self.import_season(number as u32).await {
                Ok(Some(saved)) => self.download_stills(saved.stills, index == 0).await,
                Ok(None) => {
                    tracing::warn!("[API] ⚠️ TMDB lists season {} of show {} but has no page for it. Skipping.", number, self.tmdb_id);
                }
                Err(e) => {
                    tracing::error!("[API] 🚨 Season {} of show {} couldn't be imported: {}", number, self.tmdb_id, e);
                    missing.push(number);
                }
            }
        }
        self.report_progress(seasons.len() + 1, seasons.len());
        missing
    }

    fn report_progress(&self, current: usize, total: usize) {
        let _ = self.app.emit(
            "sync-progress",
            json!({
                "mediaId": self.media_id,
                "tmdbId": self.tmdb_id,
                "currentSeason": current,
                "totalSeasons": total
            }),
        );
    }

    /// `None` if TMDB doesn't have the season.
    async fn import_season(&self, number: u32) -> Result<Option<SavedSeason>, AppError> {
        let state = self.app.state::<AppState>();
        let mut attempt = 0;
        let episodes = loop {
            attempt += 1;
            check_rate_limit(&state).await;
            match crate::tmdb::get_tv_season_episodes(self.api_key, self.tmdb_id, number).await {
                Ok(episodes) => break episodes,
                Err(AppError::Custom(e)) if e == "NOT_FOUND" => return Ok(None),
                Err(e) if attempt >= MAX_ATTEMPTS || self.token.is_cancelled() => return Err(e),
                // A wrong key doesn't get better by trying again.
                Err(e @ AppError::ApiKeyRejected) => return Err(e),
                Err(AppError::Custom(e)) if e.starts_with("RATE_LIMIT:") => {
                    let wait = e["RATE_LIMIT:".len()..].parse::<u64>().unwrap_or(1);
                    tracing::warn!("[API] ⚠️ Rate limited. Pausing for {} seconds.", wait);
                    state.rate_limit_reset.store(chrono::Utc::now().timestamp() + wait as i64, Ordering::SeqCst);
                    state.is_rate_limited.store(true, Ordering::SeqCst);
                }
                Err(e) => {
                    tracing::warn!("[API] ⚠️ Season {} failed ({}), trying again.", number, e);
                    tokio::time::sleep(Duration::from_secs(attempt as u64)).await;
                }
            }
        };

        let (media_id, defaults) = (self.media_id, self.defaults);
        tokio::task::spawn_blocking(move || crate::error::handle_panic(|| save_season(media_id, number, &episodes, defaults)))
            .await
            .unwrap_or_else(|_| Err(AppError::Custom("Task panicked".to_string())))
            .map(Some)
    }

    /// Downloads the first season's images right away, since that's the one on
    /// screen, and the others in the background.
    async fn download_stills(&self, stills: Vec<(i32, String)>, wait: bool) {
        let token = self.token.clone();
        let high_performance_mode = self.high_performance_mode;
        let download = async move {
            let mut tasks = Vec::new();
            for (episode_id, path) in stills {
                if token.is_cancelled() {
                    break;
                }
                let Ok(permit) = crate::tmdb::GLOBAL_IMAGE_SEMAPHORE.acquire().await else { break };
                tasks.push(tokio::spawn(async move {
                    crate::tmdb::download_episode_still(&path, episode_id, high_performance_mode).await;
                    drop(permit);
                }));
            }
            for task in tasks {
                let _ = task.await;
            }
        };
        if wait {
            download.await;
        } else {
            tokio::spawn(download);
        }
    }
}

/// Stores the episodes of one season, all or none. Existing episodes get TMDB's
/// current details but keep their watched status, position and any air date the
/// user edited.
pub fn save_season(
    media_id: i32,
    season_num: u32,
    episodes: &[Value],
    defaults: EpisodeDefaults,
) -> Result<SavedSeason, AppError> {
    let shorten = |text: &str| -> String {
        if text.chars().count() > MAX_OVERVIEW_CHARS {
            text.chars().take(MAX_OVERVIEW_CHARS).chain("...".chars()).collect()
        } else {
            text.to_string()
        }
    };

    let mut conn = get_db_connection()?;
    let tx = conn.transaction()?;
    let mut saved = SavedSeason { episodes: 0, stills: Vec::new() };
    {
        let mut upsert = tx.prepare(
            "INSERT INTO Episodes (media_id, season_num, ep_num, \"title\", runtime, still_path, overview, season_overview, status, watch_count, air_date, is_exact_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(media_id, season_num, ep_num) DO UPDATE SET
                 \"title\" = excluded.\"title\",
                 runtime = CASE WHEN excluded.runtime > 0 THEN excluded.runtime ELSE runtime END,
                 still_path = COALESCE(excluded.still_path, still_path),
                 overview = excluded.overview,
                 season_overview = excluded.season_overview,
                 air_date = CASE WHEN COALESCE(is_air_date_manual, 0) != 0 OR excluded.air_date IS NULL THEN air_date ELSE excluded.air_date END,
                 is_exact_date = CASE WHEN COALESCE(is_air_date_manual, 0) != 0 OR excluded.air_date IS NULL THEN is_exact_date ELSE excluded.is_exact_date END
             RETURNING id",
        )?;
        for ep in episodes {
            let number = ep["ep_num"].as_u64().unwrap_or(0) as u32;
            if number == 0 && season_num != 0 {
                continue;
            }
            // A full date or just a year; anything else is unknown.
            let air_date = ep["air_date"]
                .as_str()
                .filter(|d| d.len() == 4 || NaiveDate::parse_from_str(d, "%Y-%m-%d").is_ok());
            let still = ep["still_path"].as_str().filter(|p| !p.is_empty());
            let runtime = ep["runtime"].as_i64().filter(|r| *r > 0).unwrap_or(defaults.runtime as i64);
            let episode_id: i32 = upsert.query_row(
                params![
                    media_id,
                    season_num,
                    number,
                    ep["title"].as_str().unwrap_or("Unknown Title"),
                    runtime,
                    still,
                    shorten(ep["overview"].as_str().unwrap_or("")),
                    shorten(ep["season_overview"].as_str().unwrap_or("")),
                    defaults.status,
                    defaults.watch_count,
                    air_date,
                    ep["is_exact_date"].as_bool().unwrap_or(true),
                ],
                |row| row.get(0),
            )?;
            if let Some(path) = still {
                saved.stills.push((episode_id, path.to_string()));
            }
            saved.episodes += 1;
        }
    }
    tx.commit()?;
    Ok(saved)
}
