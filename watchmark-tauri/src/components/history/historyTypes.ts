/** Mirrors the payload produced by `fetch_history` in src-tauri/src/commands.rs. */

export type HistoryFilter = "All" | "TV" | "Movie";

export type WatchState = "completed" | "partial" | "marked" | "archived";

export interface TimeCapsule {
  years: number;
  months: number;
  days: number;
  total_days: number;
  is_early: boolean;
}

export interface HistoryEntry {
  hist_id: number;
  /** Every history row merged into this entry (repeat plays of one episode). */
  hist_ids: number[];
  play_count: number;
  timestamp: number;
  date_key: string;
  formatted_time: string;
  is_utc_fallback: boolean;
  is_legacy: boolean;
  watch_state: WatchState;
  /** Minutes of the episode played, from its runtime; 0 if only marked as watched. */
  watched_minutes: number;
  /** Seconds spent watching, including short breaks. Estimated for plays before v1.2.4. */
  actual_seconds: number;
  /** Measured since v1.2.4, for the most complete play; null before. */
  paused_seconds: number | null;
  /** Seconds of the file seen at least once, and its real length. */
  seen_seconds: number | null;
  file_seconds: number | null;
  progress_percent: number;
  pause_count: number;
  /** Current resume position of the episode in seconds (not of this play). */
  resume_position: number;
  episode_id: number;
  season_num: number;
  ep_num: number;
  ep_title: string;
  still_path: string;
  air_date: string;
  is_date_known: boolean;
  is_exact_date: boolean;
  time_capsule: TimeCapsule | null;
  runtime: number;
  media_id: number;
  show_title: string;
  media_type: string;
  file_path: string | null;
  poster_path: string;
  backdrop_path: string;
}

export interface HistoryGroup {
  id: string;
  kind: "single" | "session";
  media_id: number;
  media_type: string;
  show_title: string;
  is_legacy: boolean;
  date_key: string;
  start_ts: number;
  end_ts: number;
  watched_minutes: number;
  actual_seconds: number;
  episode_count: number;
  hist_ids: number[];
  entries: HistoryEntry[];
}

export interface HistoryCursor {
  timestamp: number;
  id: number;
}

export interface HistoryPage {
  groups: HistoryGroup[];
  next_cursor: HistoryCursor | null;
  has_more: boolean;
}

/** Which plays the tab shows. The timeline and the calendar always share it. */
export interface HistoryQuery {
  filter: HistoryFilter;
  /** Show one title only. */
  media: { id: number; title: string } | null;
  search: string;
}

/** Mirrors the payload produced by `fetch_history_overview`. Newest day first. */
export interface HistoryOverview {
  days: HistoryOverviewDay[];
  titles: Record<string, { title: string; media_type: string; poster_path: string }>;
}

export interface HistoryOverviewDay {
  date: string;
  /** `episode_ids` has one item per play, so an episode can repeat. */
  titles: { media_id: number; minutes: number; actual_seconds: number; episode_ids: number[]; marked: number }[];
}

/** View state kept in the app store so returning to the tab is instant. */
export interface HistorySnapshot {
  query: HistoryQuery;
  overview: HistoryOverview | null;
  groups: HistoryGroup[];
  cursor: HistoryCursor | null;
  hasMore: boolean;
  scrollTop: number;
}
