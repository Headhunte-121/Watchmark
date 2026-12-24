// WATCHMARK TRACING DIRECTIVE:
// 1. Use tracing::instrument on all public commands/logic blocks.
// 2. Prefer structured logging: info!(action = "...", id = ?, "Message").
// 3. No raw println! allowed.

//! Measures one play from what VLC reports about once a second.
//!
//! The play is recorded as stretches: from one position to another, at one
//! speed, without a pause or a jump, plus every pause. Everything else (time
//! spent, parts seen, skips, rewatched scenes, speed, breaks) follows from
//! them, so statistics added later also work for plays recorded today.

use rusqlite::{params, Connection};
use std::time::{Duration, Instant};

/// Longest gap between two answers from VLC that still counts. Anything longer
/// means the PC was asleep or VLC was stuck.
const MAX_GAP: Duration = Duration::from_secs(15);
/// How far the position may be off from where it should be before it's a jump.
/// VLC rounds its clock, and an answer can be late.
const JUMP_TOLERANCE_SECS: f64 = 3.0;
/// Shorter stretches come from VLC opening the file or from dragging the slider.
const MIN_STRETCH_SECS: f64 = 1.0;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum PlayState {
    Playing,
    Paused,
    /// Stopped, opening or unknown.
    Idle,
}

impl PlayState {
    pub fn from_vlc(state: &str) -> Self {
        match state {
            "playing" => PlayState::Playing,
            "paused" => PlayState::Paused,
            _ => PlayState::Idle,
        }
    }
}

/// What a stretch was. Stored in `Play_Stretches.kind`.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind {
    Playing,
    /// A pause that ended with playing on.
    Pause,
    /// Paused, and never resumed in this play.
    LeftPaused,
}

impl Kind {
    fn as_str(self) -> &'static str {
        match self {
            Kind::Playing => "playing",
            Kind::Pause => "pause",
            Kind::LeftPaused => "left_paused",
        }
    }
}

#[derive(Clone, Debug)]
struct Stretch {
    kind: Kind,
    /// Unix time.
    started_at: i64,
    ended_at: i64,
    /// Seconds into the file.
    from: f64,
    to: f64,
    rate: f64,
}

struct Sample {
    at: Instant,
    state: PlayState,
    position: f64,
    rate: f64,
}

#[derive(Default)]
pub struct PlayMeter {
    playing: Duration,
    stretches: Vec<Stretch>,
    current: Option<Stretch>,
    /// The pause VLC is in now. Measured by the clock, so it also covers time
    /// the PC was asleep.
    pause: Option<Stretch>,
    last: Option<Sample>,
    /// Length of the file as VLC reports it.
    length: f64,
}

impl PlayMeter {
    /// Records one answer from VLC. `position` is in seconds.
    pub fn sample(&mut self, state: PlayState, position: f64, rate: f64, length: f64) {
        let now = chrono::Utc::now().timestamp();
        let rate = if rate > 0.0 { rate } else { 1.0 };
        if length > 0.0 {
            self.length = length;
        }

        let gap = self.count_time_since_last();
        let continues = match (&self.last, gap) {
            (Some(last), Some(gap)) if last.state == PlayState::Playing && (last.rate - rate).abs() < 0.01 => {
                let expected = last.position + gap.as_secs_f64() * rate;
                position >= last.position && (position - expected).abs() <= JUMP_TOLERANCE_SECS
            }
            _ => false,
        };

        if continues && state != PlayState::Idle {
            if let Some(stretch) = &mut self.current {
                stretch.to = stretch.to.max(position);
                stretch.ended_at = now;
            }
        }
        if !continues || state != PlayState::Playing {
            self.close_stretch();
        }
        match state {
            PlayState::Paused => {
                self.pause
                    .get_or_insert(Stretch {
                        kind: Kind::LeftPaused,
                        started_at: now,
                        ended_at: now,
                        from: position,
                        to: position,
                        rate,
                    })
                    .ended_at = now;
            }
            PlayState::Playing => {
                if let Some(mut pause) = self.pause.take() {
                    pause.kind = Kind::Pause;
                    pause.ended_at = now;
                    self.keep_pause(pause);
                }
            }
            PlayState::Idle => {}
        }
        if state == PlayState::Playing && self.current.is_none() {
            self.current = Some(Stretch { kind: Kind::Playing, started_at: now, ended_at: now, from: position, to: position, rate });
        }
        self.last = Some(Sample { at: Instant::now(), state, position, rate });
    }

    /// Counts what happened since the last answer. Call once when the play ends.
    pub fn finish(&mut self) {
        if let Some(gap) = self.count_time_since_last() {
            let was_playing = matches!(&self.last, Some(last) if last.state == PlayState::Playing);
            if let (true, Some(stretch)) = (was_playing, &mut self.current) {
                stretch.to += gap.as_secs_f64() * stretch.rate;
                if self.length > 0.0 {
                    stretch.to = stretch.to.min(self.length);
                }
                stretch.ended_at = chrono::Utc::now().timestamp();
            }
        }
        self.close_stretch();
        if let Some(pause) = self.pause.take() {
            self.keep_pause(pause);
        }
        self.last = None;
    }

    /// Adds the time since the last answer to what VLC was doing then. `None`
    /// if there was no answer yet or it's too long ago to know.
    fn count_time_since_last(&mut self) -> Option<Duration> {
        let last = self.last.as_ref()?;
        let gap = last.at.elapsed();
        if gap > MAX_GAP {
            return None;
        }
        match last.state {
            PlayState::Playing => self.playing += gap,
            PlayState::Paused | PlayState::Idle => {}
        }
        Some(gap)
    }

    fn keep_pause(&mut self, pause: Stretch) {
        if pause.ended_at > pause.started_at {
            self.stretches.push(pause);
        }
    }

    fn close_stretch(&mut self) {
        if let Some(stretch) = self.current.take() {
            if stretch.to - stretch.from >= MIN_STRETCH_SECS {
                self.stretches.push(stretch);
            }
        }
    }

    /// Finished stretches plus the running one and the pause VLC is in.
    fn all_stretches(&self) -> impl Iterator<Item = &Stretch> {
        self.stretches
            .iter()
            .chain(self.current.iter().filter(|s| s.to - s.from >= MIN_STRETCH_SECS))
            .chain(self.pause.iter().filter(|p| p.ended_at > p.started_at))
    }

    fn paused_seconds(&self) -> i64 {
        self.all_stretches()
            .filter(|s| s.kind != Kind::Playing)
            .map(|s| s.ended_at - s.started_at)
            .sum()
    }

    /// Seconds of the file seen at least once.
    fn seen_seconds(&self) -> f64 {
        let mut parts: Vec<(f64, f64)> = self
            .all_stretches()
            .filter(|s| s.kind == Kind::Playing)
            .map(|s| (s.from, s.to))
            .collect();
        parts.sort_by(|a, b| a.0.total_cmp(&b.0));
        let (mut seen, mut reached) = (0.0, f64::MIN);
        for (from, to) in parts {
            let from = from.max(reached);
            if to > from {
                seen += to - from;
                reached = to;
            }
        }
        seen
    }

    /// Writes the measurements of this play. Also moves its end time along, so
    /// it's known even if WatchMark never gets to finish the session.
    pub fn save(&self, conn: &mut Connection, history_id: i64) -> rusqlite::Result<()> {
        let round = |seconds: f64| seconds.round() as i64;
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE History SET played_seconds = ?, paused_seconds = ?, seen_seconds = ?, file_seconds = ?,
                    end_time = strftime('%Y-%m-%d %H:%M:%S', 'now')
             WHERE id = ?",
            params![
                round(self.playing.as_secs_f64()),
                self.paused_seconds(),
                round(self.seen_seconds()),
                (self.length > 0.0).then(|| round(self.length)),
                history_id
            ],
        )?;
        tx.execute("DELETE FROM Play_Stretches WHERE history_id = ?", params![history_id])?;
        {
            let mut insert = tx.prepare_cached(
                "INSERT INTO Play_Stretches (history_id, kind, started_at, ended_at, from_second, to_second, rate)
                 VALUES (?, ?, ?, ?, ?, ?, ?)",
            )?;
            for s in self.all_stretches() {
                insert.execute(params![history_id, s.kind.as_str(), s.started_at, s.ended_at, round(s.from), round(s.to), s.rate])?;
            }
        }
        tx.commit()
    }
}
