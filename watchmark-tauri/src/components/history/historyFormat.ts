import type { HistoryEntry, HistoryGroup, TimeCapsule } from "./historyTypes";

/** Parses a backend `YYYY-MM-DD` key as a local calendar date. */
export function parseDateKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Today", "Yesterday", else "Monday, March 10[, 2024]". */
export function formatDayHeading(key: string, now: Date = new Date()): string {
  const d = parseDateKey(key);
  if (!d) return "Unknown date";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes || 0));
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

export function episodeCode(e: Pick<HistoryEntry, "season_num" | "ep_num">): string {
  return e.season_num === 0 ? `Special ${e.ep_num}` : `S${e.season_num} E${e.ep_num}`;
}

export function isMovie(mediaType: string): boolean {
  return mediaType === "Movie";
}

/** When a session began: "7:10 PM", or "11:20 PM the day before" if it ran past midnight. */
export function sessionStart(group: HistoryGroup): string {
  const start = new Date(group.start_ts * 1000);
  const end = new Date(group.end_ts * 1000);
  const time = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return start.toDateString() === end.toDateString() ? time : `${time} the day before`;
}

/** "S1 E3 to S1 E7" for the episodes of a session. */
export function sessionRange(entries: HistoryEntry[]): string {
  const eps = [...entries].sort((a, b) => a.season_num - b.season_num || a.ep_num - b.ep_num);
  const first = eps[0];
  const last = eps[eps.length - 1];
  if (!first) return "";
  return first.episode_id === last.episode_id
    ? episodeCode(first)
    : `${episodeCode(first)} to ${episodeCode(last)}`;
}

/** Marked as watched by hand, nothing in it was played. */
export function isMarkedOnly(group: HistoryGroup): boolean {
  return group.entries.every(e => e.watch_state === "marked");
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function timeCapsuleLabel(tc: TimeCapsule | null): { text: string; tone: "early" | "premiere" | "muted" } | null {
  if (!tc) return null;
  if (tc.is_early) return { text: "Early watch", tone: "early" };
  if (tc.total_days === 0) return { text: "On premiere day", tone: "premiere" };
  const span =
    tc.years >= 1 ? `${tc.years}y` :
    tc.months >= 1 ? `${tc.months}mo` :
    `${tc.days}d`;
  return { text: `${span} after airing`, tone: "muted" };
}
