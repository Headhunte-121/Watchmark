import { memo, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatImagePath } from "../../utils/imageFormat";
import type { HistoryOverview, HistoryOverviewDay, HistoryQuery } from "./historyTypes";
import { ACTUAL_TIME_HINT, parseDateKey, plural, timeLabels } from "./historyFormat";

interface HistoryCalendarProps {
  overview: HistoryOverview;
  query: HistoryQuery;
  /** Month on show, as "YYYY-MM". */
  month: string;
  onMonthChange: (month: string) => void;
  /** Day at the top of the timeline. */
  activeDay: string | null;
  /** Day being loaded after a click. */
  pendingDay: string | null;
  onSelectDay: (date: string) => void;
  onSelectTitle: (media: { id: number; title: string }) => void;
}

const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]";
const TOP_TITLES = 5;

const pad = (n: number) => String(n).padStart(2, "0");
export const monthOf = (date: string) => date.slice(0, 7);
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** First day of the week where the user lives: 0 is Sunday. */
const firstWeekday = (() => {
  try {
    const locale = new Intl.Locale(navigator.language) as any;
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
  } catch {
    return 1;
  }
})();

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => {
  // 7 January 2024 was a Sunday.
  const d = new Date(2024, 0, 7 + firstWeekday + i);
  return { short: d.toLocaleDateString("en-US", { weekday: "short" }), long: d.toLocaleDateString("en-US", { weekday: "long" }) };
});

/** Totals for a set of days. Episodes only marked as watched don't count. */
export function summarize(days: HistoryOverviewDay[], titles: HistoryOverview["titles"]) {
  const byTitle = new Map<number, { id: number; minutes: number; actual: number; plays: number; episodes: Set<number> }>();
  let minutes = 0;
  let actual = 0;
  let daysWatched = 0;
  for (const day of days) {
    let played = false;
    for (const t of day.titles) {
      if (t.episode_ids.length === 0) continue;
      played = true;
      minutes += t.minutes;
      actual += t.actual_seconds;
      const total = byTitle.get(t.media_id) ?? { id: t.media_id, minutes: 0, actual: 0, plays: 0, episodes: new Set<number>() };
      total.minutes += t.minutes;
      total.actual += t.actual_seconds;
      total.plays += t.episode_ids.length;
      t.episode_ids.forEach(id => total.episodes.add(id));
      byTitle.set(t.media_id, total);
    }
    if (played) daysWatched++;
  }
  const top = [...byTitle.values()].sort((a, b) => b.actual - a.actual || b.minutes - a.minutes);
  const isMovieTitle = (id: number) => titles[id]?.media_type === "Movie";
  return {
    minutes,
    actual,
    daysWatched,
    top,
    movies: top.filter(t => isMovieTitle(t.id)).length,
    episodes: top.reduce((n, t) => (isMovieTitle(t.id) ? n : n + t.episodes.size), 0),
  };
}

export const countLabel = (s: { episodes: number; movies: number }) =>
  [s.episodes > 0 && plural(s.episodes, "episode"), s.movies > 0 && plural(s.movies, "movie")].filter(Boolean).join(" and ");

function Poster({ path }: { path?: string }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) return null;
  return (
    <img
      src={formatImagePath(path, "w185")}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="absolute inset-0 w-full h-full object-cover"
    />
  );
}

/** A month of watching, with each day showing the poster of what was watched most. */
export const HistoryCalendar = memo(function HistoryCalendar({
  overview,
  query,
  month,
  onMonthChange,
  activeDay,
  pendingDay,
  onSelectDay,
  onSelectTitle,
}: HistoryCalendarProps) {
  const { titles } = overview;
  const byDate = useMemo(() => new Map(overview.days.map(d => [d.date, d])), [overview.days]);
  const summary = useMemo(
    () => summarize(overview.days.filter(d => monthOf(d.date) === month), titles),
    [overview.days, titles, month],
  );

  const totals = timeLabels(summary.actual, summary.minutes);

  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(year, monthNumber - 1, 1);
  const dayCount = new Date(year, monthNumber, 0).getDate();
  const blanks = (first.getDay() - firstWeekday + 7) % 7;
  const monthName = first.toLocaleDateString("en-US", { month: "long" });

  const today = todayKey();
  const oldest = overview.days.length > 0 ? monthOf(overview.days[overview.days.length - 1].date) : monthOf(today);
  const newest = monthOf(today);

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-1 gap-x-10 gap-y-5">
      <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-white" aria-live="polite">{monthName} {year}</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMonthChange(shiftMonth(month, -1))}
            disabled={month <= oldest}
            aria-label="Previous month"
            className={`w-9 h-9 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-25 disabled:pointer-events-none transition-colors ${FOCUS}`}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onMonthChange(shiftMonth(month, 1))}
            disabled={month >= newest}
            aria-label="Next month"
            className={`w-9 h-9 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-25 disabled:pointer-events-none transition-colors ${FOCUS}`}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map(d => (
          <span key={d.long} className="text-center text-xs text-[#8E929C] pb-0.5" title={d.long}>{d.short}</span>
        ))}
        {Array.from({ length: blanks }, (_, i) => <span key={`blank-${i}`} aria-hidden="true" />)}
        {Array.from({ length: dayCount }, (_, i) => {
          const date = `${month}-${pad(i + 1)}`;
          const day = byDate.get(date);
          const isToday = date === today;
          const played = (day?.titles ?? []).filter(t => t.episode_ids.length > 0).sort((a, b) => b.actual_seconds - a.actual_seconds || b.minutes - a.minutes);
          const numberTone = isToday
            ? "font-bold text-[#FF8533]"
            : played.length > 0 ? "font-bold text-white"
            : date > today ? "text-white/25"
            : "text-white/45";
          const number = <span className={`absolute z-10 top-1 left-1.5 text-xs tabular-nums ${numberTone}`}>{i + 1}</span>;
          if (!day) {
            return (
              <span key={date} className={`relative aspect-[2/3] rounded-md ${date > today ? "" : "bg-white/[0.025]"}`}>
                {number}
              </span>
            );
          }
          const time = timeLabels(
            played.reduce((sum, t) => sum + t.actual_seconds, 0),
            played.reduce((sum, t) => sum + t.minutes, 0),
          );
          const names = (played.length > 0 ? played : day.titles).map(t => titles[t.media_id]?.title).filter(Boolean);
          const heading = parseDateKey(date)?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
          const label = `${heading}. ${played.length > 0 ? [time.actual, time.runtime].filter(Boolean).join(", ") || "Started" : "Marked as watched"}: ${names.slice(0, 4).join(", ")}${names.length > 4 ? ` and ${names.length - 4} more` : ""}`;
          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelectDay(date)}
              aria-label={label}
              aria-current={activeDay === date ? "date" : undefined}
              title={label}
              className={`relative aspect-[2/3] overflow-hidden rounded-md bg-[#1F222A] text-white transition-transform hover:scale-[1.06] motion-reduce:hover:scale-100 ${FOCUS} ${
                activeDay === date ? "outline outline-2 outline-offset-2 outline-[#FF6B00]" : ""
              } ${pendingDay === date ? "animate-pulse" : ""}`}
            >
              {played.length > 0 && (
                <>
                  <Poster key={played[0].media_id} path={titles[played[0].media_id]?.poster_path} />
                  <span className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-black/90 to-transparent" aria-hidden="true" />
                </>
              )}
              {number}
            </button>
          );
        })}
      </div>

      </div>

      <div>
      <p className="text-sm leading-relaxed text-[#A0AEC0]">
        {summary.daysWatched > 0
          ? <span className="text-[#A0AEC0]" title={ACTUAL_TIME_HINT}>
              {totals.actual && <><strong className="text-white">{totals.actual}</strong>, </>}{totals.runtime} over {plural(summary.daysWatched, "day")}: {countLabel(summary)}.
            </span>
          : `Nothing watched in ${monthName}${query.search || query.media ? " that matches" : ""}.`}
      </p>

      {!query.media && summary.top.length > 1 && (
        <section className="mt-6">
          <h3 className="text-sm font-bold text-white mb-2">Most watched in {monthName}</h3>
          <ol>
            {summary.top.slice(0, TOP_TITLES).map(t => {
              const info = titles[t.id];
              const time = timeLabels(t.actual, t.minutes);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTitle({ id: t.id, title: info?.title ?? "" })}
                    title={`Show only ${info?.title}`}
                    className={`w-full flex items-center gap-3 -mx-2 px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] transition-colors ${FOCUS}`}
                  >
                    <span className="relative w-8 h-12 flex-shrink-0 overflow-hidden rounded bg-[#1F222A]"><Poster path={info?.poster_path} /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-white truncate">{info?.title}</span>
                      <span className="block text-xs text-[#8E929C]">{info?.media_type !== "Movie" ? plural(t.episodes.size, "episode") : t.plays > 1 ? `Movie, played ${t.plays} times` : "Movie"}</span>
                    </span>
                    <span className="flex-shrink-0 text-right tabular-nums">
                      <span className="block text-sm text-white">{time.actual ?? time.runtime}</span>
                      {time.actual && <span className="block text-xs text-[#8E929C]">{time.runtime}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      </div>
    </div>
  );
});
