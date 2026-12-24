import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AlertTriangle, ArrowUp, CalendarDays, Film, History as HistoryIcon, Loader2, RefreshCw, SearchX, Trash2, Tv, X } from "lucide-react";
import { useAsyncInvoke } from "../hooks/useAsyncInvoke";
import { useAppStore } from "../store/useAppStore";
import { useUiStore } from "../store/uiStore";
import { logger } from "../utils/logger";
import { toast } from "../utils/toast";
import { HistoryEntryRow } from "./history/HistoryEntryRow";
import { HistorySessionCard } from "./history/HistorySessionCard";
import { HistoryCalendar, monthOf, summarize, todayKey } from "./history/HistoryCalendar";
import { ACTUAL_TIME_HINT, formatDayHeading, formatDuration, parseDateKey, timeLabels } from "./history/historyFormat";
import type {
  HistoryCursor,
  HistoryEntry,
  HistoryFilter,
  HistoryGroup,
  HistoryOverview,
  HistoryPage,
  HistoryQuery,
} from "./history/historyTypes";

const PAGE_SIZE = 40;
const UNDO_WINDOW_MS = 5000;
const AUTO_APPLY_SCROLL_THRESHOLD = 160;
const SEARCH_DEBOUNCE_MS = 250;
/** Height of the app header, which the day headings stick to. */
const HEADER_HEIGHT = 64;
/** Beyond this distance a jump skips the smooth scroll. */
const SMOOTH_SCROLL_LIMIT = 4000;

const ALL_HISTORY: HistoryQuery = { filter: "All", media: null, search: "" };
const isRestricted = (q: HistoryQuery) => q.filter !== "All" || q.media !== null || q.search !== "";
/** The part of the request that says which plays to include. */
const queryArgs = (q: HistoryQuery) => ({
  mediaType: q.filter === "All" ? null : q.filter,
  mediaId: q.media?.id ?? null,
  search: q.search || null,
});

const FILTERS: { value: HistoryFilter; label: string; icon: typeof Tv | null }[] = [
  { value: "All", label: "All", icon: null },
  { value: "TV", label: "TV Shows", icon: Tv },
  { value: "Movie", label: "Movies", icon: Film },
];

// ---------------------------------------------------------------------------
// Pending removals live outside the component so the undo window survives
// navigating away from the tab.
// ---------------------------------------------------------------------------
const hiddenHistIds = new Set<number>();
const hiddenListeners = new Set<() => void>();
const notifyHidden = () => hiddenListeners.forEach(fn => fn());

function scheduleRemoval(ids: number[], label: string) {
  const unique = Array.from(new Set(ids));
  unique.forEach(id => hiddenHistIds.add(id));
  notifyHidden();

  let undone = false;
  const restore = () => {
    unique.forEach(id => hiddenHistIds.delete(id));
    notifyHidden();
  };

  const timer = window.setTimeout(async () => {
    if (undone) return;
    try {
      await invoke("delete_history_entries", { historyIds: unique });
      logger.ipcSuccess(`Removed ${unique.length} history entr${unique.length === 1 ? "y" : "ies"}.`);
    } catch (e: any) {
      logger.error("Failed to remove history entries", e);
      restore();
      toast.error(`Couldn't remove "${label}" from history. ${typeof e === "string" ? e : ""}`.trim());
    }
  }, UNDO_WINDOW_MS);

  toast.info(`Removed "${label}" from history`, {
    duration: UNDO_WINDOW_MS,
    action: {
      label: "Undo",
      onClick: () => {
        undone = true;
        window.clearTimeout(timer);
        restore();
        logger.click(`Undo history removal for '${label}'`);
      },
    },
  });
}

function useHiddenIds(): Set<number> {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force(n => n + 1);
    hiddenListeners.add(fn);
    return () => {
      hiddenListeners.delete(fn);
    };
  }, []);
  return hiddenHistIds;
}

interface ListState {
  groups: HistoryGroup[];
  cursor: HistoryCursor | null;
  hasMore: boolean;
  status: "loading" | "ready" | "error";
}

const EMPTY_LIST: ListState = { groups: [], cursor: null, hasMore: false, status: "loading" };

const isHistoryPage = (v: unknown): v is HistoryPage =>
  !!v && typeof v === "object" && Array.isArray((v as HistoryPage).groups);

/** Identifies what a list shows, leaving out plays the user has removed. */
const visibleSignature = (groups: HistoryGroup[]) =>
  groups
    .map(g => g.hist_ids.filter(id => !hiddenHistIds.has(id)))
    .filter(ids => ids.length > 0)
    .map(ids => `${ids[0]}:${ids.length}`);

const describeError = (e: unknown) =>
  typeof e === "string" ? e : e && typeof e === "object" && "message" in e ? String((e as any).message) : "Unknown error";

function friendlyPlayError(e: unknown): string {
  const raw = describeError(e);
  if (raw.includes("FILE_NOT_FOUND")) return "The video file is missing. Rescan your library or relink it from the show page.";
  if (raw.includes("System Busy")) return "WatchMark is optimizing the database. Try again in a moment.";
  return `Couldn't start VLC: ${raw}`;
}

// ---------------------------------------------------------------------------

interface HistoryProps {
  onNavigateToMedia: (mediaId: number, seasonNum?: number) => void;
  /** Text in the app's header search, which searches history on this tab. */
  searchQuery: string;
  onClearSearch: () => void;
  onSearchTmdb: () => void;
}

export default function History({ onNavigateToMedia, searchQuery, onClearSearch, onSearchTmdb }: HistoryProps) {
  const asyncInvoke = useAsyncInvoke();
  const historyVersion = useAppStore(s => s.historyVersion);
  const setHistorySnapshot = useAppStore(s => s.setHistorySnapshot);
  const hiddenIds = useHiddenIds();

  const [query, setQuery] = useState<HistoryQuery>(ALL_HISTORY);
  const [overview, setOverview] = useState<HistoryOverview | null>(null);
  const [month, setMonth] = useState(() => monthOf(todayKey()));
  const [activeDay, setActiveDay] = useState<string | null>(null);
  const [pendingDay, setPendingDay] = useState<string | null>(null);
  /** Only matters in a narrow window, where the calendar opens from a button. */
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [list, setList] = useState<ListState>(EMPTY_LIST);
  const [errorText, setErrorText] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [newActivity, setNewActivity] = useState(false);
  const [launchingId, setLaunchingId] = useState<number | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const { groups, hasMore, status } = list;

  const containerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  /** Kept up to date while scrolling: the element is already gone on unmount. */
  const scrollTopRef = useRef(0);
  /** Scroll position to return to once the restored list has been drawn. */
  const restoreScrollTo = useRef<number | null>(null);
  const requestSeq = useRef(0);
  /** Token of the load-more request in flight, or null. */
  const loadMoreToken = useRef<object | null>(null);
  // Synchronous mirrors of state, read by async callbacks and the unmount
  // snapshot. They are only written through commit() / setQuerySync()
  // together with state, so they can never disagree (StrictMode remounts and
  // the unmount snapshot read them before React re-renders).
  const listRef = useRef<ListState>(EMPTY_LIST);
  const queryRef = useRef<HistoryQuery>(ALL_HISTORY);
  const overviewRef = useRef<HistoryOverview | null>(null);
  const overviewSeq = useRef(0);
  /** Until then the timeline is still scrolling to a chosen day. */
  const jumpingUntil = useRef(0);

  const commit = useCallback((next: ListState | ((prev: ListState) => ListState)) => {
    const value = typeof next === "function" ? next(listRef.current) : next;
    listRef.current = value;
    setList(value);
  }, []);

  const setQuerySync = useCallback((q: HistoryQuery) => {
    queryRef.current = q;
    setQuery(q);
  }, []);

  const cancelLoadMore = useCallback(() => {
    loadMoreToken.current = null;
    setLoadingMore(false);
  }, []);

  const fetchPage = useCallback(
    async (after: HistoryCursor | null, q: HistoryQuery, untilTs: number | null = null): Promise<HistoryPage | null> => {
      const res = await asyncInvoke<HistoryPage>(
        "fetch_history",
        { cursor: after, pageSize: PAGE_SIZE, untilTs, ...queryArgs(q) },
        20000,
      );
      if (res === null) return null; // component unmounted
      if (!isHistoryPage(res)) throw new Error("Unexpected response from fetch_history");
      return res;
    },
    [asyncInvoke],
  );

  const applyFirstPage = useCallback(
    (page: HistoryPage) => {
      cancelLoadMore();
      commit({ groups: page.groups, cursor: page.next_cursor, hasMore: page.has_more, status: "ready" });
      setLoadMoreFailed(false);
      setNewActivity(false);
    },
    [commit, cancelLoadMore],
  );

  /** Loads the calendar. The timeline works without it, so failures are only logged. */
  const loadOverview = useCallback(async () => {
    const seq = ++overviewSeq.current;
    try {
      const res = await asyncInvoke<HistoryOverview>("fetch_history_overview", queryArgs(queryRef.current), 20000);
      if (!res || seq !== overviewSeq.current) return;
      overviewRef.current = res;
      setOverview(res);
    } catch (e) {
      logger.error("Failed to load the history calendar", e);
    }
  }, [asyncInvoke]);

  /** Loads the newest page, replacing the list. */
  const loadFirst = useCallback(
    async () => {
      const q = queryRef.current;
      const seq = ++requestSeq.current;
      cancelLoadMore();
      setPendingDay(null);
      commit({ ...EMPTY_LIST, status: "loading" });
      try {
        const page = await fetchPage(null, q);
        if (!page || seq !== requestSeq.current) return;
        applyFirstPage(page);
        containerRef.current?.scrollTo({ top: 0 });
      } catch (e) {
        if (seq !== requestSeq.current) return;
        logger.error("Failed to load watch history", e);
        setErrorText(describeError(e));
        commit({ ...EMPTY_LIST, status: "error" });
      }
    },
    [fetchPage, applyFirstPage, commit, cancelLoadMore],
  );

  /**
   * Re-fetches the newest page in the background. Applies it straight away when
   * the user is at the top, otherwise offers a "new activity" pill.
   */
  const revalidate = useCallback(async () => {
    const seq = requestSeq.current;
    const q = queryRef.current;
    loadOverview();
    try {
      const page = await fetchPage(null, q);
      if (!page || seq !== requestSeq.current || q !== queryRef.current) return;
      const current = listRef.current;
      const fresh = visibleSignature(page.groups);
      const shown = visibleSignature(current.groups);
      const same = fresh.every((s, i) => s === shown[i]) && (page.has_more || fresh.length === shown.length);
      if (same && current.status === "ready") {
        // Newest entries unchanged. A restored view without a paging cursor
        // (only the first page loaded) takes the fresh cursor.
        if (!current.cursor && current.groups.length <= page.groups.length) applyFirstPage(page);
        return;
      }
      const atTop = (containerRef.current?.scrollTop ?? 0) < AUTO_APPLY_SCROLL_THRESHOLD;
      if (atTop || current.status !== "ready" || current.groups.length === 0) {
        requestSeq.current++;
        applyFirstPage(page);
      } else {
        setNewActivity(true);
      }
    } catch (e) {
      logger.error("Background history refresh failed", e);
    }
  }, [fetchPage, applyFirstPage, loadOverview]);

  /** Loads the next older page, or everything back to `untilTs`. */
  const loadMore = useCallback(async (untilTs: number | null = null) => {
    const { hasMore: more, cursor: after, status: st } = listRef.current;
    // A jump takes over from a page that is still loading.
    if ((loadMoreToken.current && untilTs === null) || !more || !after || st !== "ready") return;
    const token = {};
    loadMoreToken.current = token;
    const seq = requestSeq.current;
    const q = queryRef.current;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await fetchPage(after, q, untilTs);
      if (!page || seq !== requestSeq.current || loadMoreToken.current !== token) return;
      commit(prev => {
        const seen = new Set(prev.groups.map(g => g.id));
        return {
          ...prev,
          groups: [...prev.groups, ...page.groups.filter(g => !seen.has(g.id))],
          cursor: page.next_cursor,
          hasMore: page.has_more,
        };
      });
    } catch (e) {
      if (seq !== requestSeq.current || loadMoreToken.current !== token) return;
      logger.error("Failed to load older history", e);
      setLoadMoreFailed(true);
      setPendingDay(null);
    } finally {
      if (loadMoreToken.current === token) {
        loadMoreToken.current = null;
        setLoadingMore(false);
      }
    }
  }, [fetchPage, commit]);

  // Mount: restore the previous view instantly, then make sure it's current.
  useEffect(() => {
    const { historySnapshot, historyPrefetch, historyVersion: version } = useAppStore.getState();
    const search = searchQuery.trim();
    if (historySnapshot && historySnapshot.version === version && historySnapshot.query.search === search) {
      setQuerySync(historySnapshot.query);
      overviewRef.current = historySnapshot.overview;
      setOverview(historySnapshot.overview);
      commit({
        groups: historySnapshot.groups,
        cursor: historySnapshot.cursor,
        hasMore: historySnapshot.hasMore,
        status: "ready",
      });
      scrollTopRef.current = historySnapshot.scrollTop;
      restoreScrollTo.current = historySnapshot.scrollTop;
    } else if (!search && historyPrefetch && historyPrefetch.version === version) {
      applyFirstPage(historyPrefetch.page);
      revalidate();
    } else {
      setQuerySync({ ...ALL_HISTORY, search });
      loadFirst();
      loadOverview();
    }

    return () => {
      const s = listRef.current;
      if (s.status === "ready") {
        setHistorySnapshot({
          query: queryRef.current,
          overview: overviewRef.current,
          groups: s.groups,
          cursor: s.cursor,
          hasMore: s.hasMore,
          scrollTop: scrollTopRef.current,
        });
      } else {
        setHistorySnapshot(null);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New plays / imports recorded elsewhere in the app.
  const mountedVersion = useRef(historyVersion);
  useEffect(() => {
    if (historyVersion === mountedVersion.current) return;
    mountedVersion.current = historyVersion;
    revalidate();
  }, [historyVersion, revalidate]);

  // Entries removed on this tab: the timeline already shows it, the calendar doesn't yet.
  useEffect(() => {
    const unlisten = listen("history-changed", () => loadOverview());
    return () => {
      unlisten.then(fn => fn()).catch(() => {});
    };
  }, [loadOverview]);

  // Drop a deleted show's entries immediately, wherever the user is scrolled.
  useEffect(() => {
    const unlisten = listen<{ media_id: number }>("media-deleted", event => {
      const id = event.payload?.media_id;
      if (typeof id === "number") commit(prev => ({ ...prev, groups: prev.groups.filter(g => g.media_id !== id) }));
    });
    return () => {
      unlisten.then(fn => fn()).catch(() => {});
    };
  }, [commit]);

  // Infinite scroll.
  useEffect(() => {
    const root = containerRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasMore || status !== "ready" || loadMoreFailed) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { root, rootMargin: "800px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, status, loadMoreFailed, loadMore, groups.length]);

  // ------------------------------------------------------------------ actions

  const applyQuery = useCallback(
    (change: Partial<HistoryQuery>) => {
      setQuerySync({ ...queryRef.current, ...change });
      loadFirst();
      loadOverview();
    },
    [setQuerySync, loadFirst, loadOverview],
  );

  const changeFilter = (f: HistoryFilter) => {
    if (f === queryRef.current.filter) return;
    logger.click(`History filter '${f}'`);
    applyQuery({ filter: f });
  };

  const showOnly = useCallback(
    (media: HistoryQuery["media"]) => {
      logger.click(media ? `Show only '${media.title}' in History` : "Show every title in History");
      applyQuery({ media });
    },
    [applyQuery],
  );

  const resetQuery = () => {
    onClearSearch();
    applyQuery(ALL_HISTORY);
  };

  // The header search box searches history while this tab is open.
  useEffect(() => {
    const search = searchQuery.trim();
    if (search === queryRef.current.search) return;
    const timer = window.setTimeout(() => applyQuery({ search }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchQuery, applyQuery]);

  const showLatest = () => {
    logger.click("Show latest history activity");
    loadFirst();
    loadOverview();
  };

  const jumpToDay = useCallback(
    (date: string) => {
      logger.click(`Jump to ${date} in History`);
      setPendingDay(date);
      setCalendarOpen(false);
      const { groups: loaded } = listRef.current;
      const oldest = loaded[loaded.length - 1];
      const start = parseDateKey(date);
      // The oldest loaded day may be incomplete, so only days after it are certain.
      if (start && (!oldest || date <= oldest.date_key)) loadMore(Math.floor(start.getTime() / 1000));
    },
    [loadMore],
  );

  const openEntry = useCallback(
    (entry: HistoryEntry) => onNavigateToMedia(entry.media_id, entry.season_num),
    [onNavigateToMedia],
  );

  const launchingRef = useRef<number | null>(null);
  const playEntry = useCallback(async (entry: HistoryEntry) => {
    if (!entry.file_path || launchingRef.current !== null) return;
    launchingRef.current = entry.episode_id;
    setLaunchingId(entry.episode_id);
    logger.click(`Play from History: '${entry.show_title}' S${entry.season_num}E${entry.ep_num}`);
    try {
      await invoke("play_episode_cmd", {
        episodeId: entry.episode_id,
        filePath: entry.file_path,
        lastPosition: entry.watch_state === "partial" ? entry.resume_position : 0,
        // The button says "Resume at …", so do that whatever the setting.
        resume: true,
      });
      logger.ipcSuccess("VLC playback launched from History");
    } catch (e) {
      logger.error("VLC launch failed from History", e);
      toast.error(friendlyPlayError(e));
    } finally {
      launchingRef.current = null;
      setLaunchingId(null);
    }
  }, []);

  const removeEntry = useCallback((entry: HistoryEntry) => {
    const label = entry.media_type === "Movie" ? entry.show_title : `${entry.show_title} S${entry.season_num}E${entry.ep_num}`;
    logger.click(`Remove '${label}' from history`);
    scheduleRemoval(entry.hist_ids, label);
  }, []);

  const removeGroup = useCallback((group: HistoryGroup) => {
    const label = `${group.show_title} (${group.episode_count} episodes)`;
    logger.click(`Remove session '${label}' from history`);
    scheduleRemoval(group.hist_ids, label);
  }, []);

  const clearAll = async () => {
    const ok = await useUiStore
      .getState()
      .showConfirm(
        "Clear watch history?",
        "This permanently removes every entry from your watch history. Watched status and resume points on your shows are not affected. This can't be undone.",
      );
    if (!ok) return;
    logger.click("Clear entire watch history");
    setIsClearing(true);
    try {
      const removed = await invoke<number>("clear_history");
      requestSeq.current++;
      cancelLoadMore();
      hiddenHistIds.clear();
      notifyHidden();
      commit({ ...EMPTY_LIST, status: "ready" });
      setNewActivity(false);
      toast.success(`Watch history cleared (${removed} entr${removed === 1 ? "y" : "ies"}).`);
    } catch (e) {
      logger.error("Failed to clear history", e);
      toast.error(`Couldn't clear history: ${describeError(e)}`);
    } finally {
      setIsClearing(false);
    }
  };

  // ------------------------------------------------------------------ derived

  const sections = useMemo(() => {
    const out: { key: string; groups: HistoryGroup[]; minutes: number; actual: number }[] = [];
    for (const group of groups) {
      const entries = group.entries.filter(e => !e.hist_ids.every(id => hiddenIds.has(id)));
      if (entries.length === 0) continue;
      const visible: HistoryGroup =
        entries.length === group.entries.length
          ? group
          : {
              ...group,
              kind: entries.length > 1 ? "session" : "single",
              entries,
              episode_count: entries.length,
              hist_ids: group.hist_ids.filter(id => !hiddenIds.has(id)),
              watched_minutes: entries.reduce((sum, e) => sum + e.watched_minutes, 0),
              actual_seconds: entries.reduce((sum, e) => sum + e.actual_seconds, 0),
            };
      const last = out[out.length - 1];
      if (last && last.key === visible.date_key) {
        last.groups.push(visible);
        last.minutes += visible.watched_minutes;
        last.actual += visible.actual_seconds;
      } else {
        out.push({ key: visible.date_key, groups: [visible], minutes: visible.watched_minutes, actual: visible.actual_seconds });
      }
    }
    return out;
    // hiddenIds is a stable Set mutated in place; useHiddenIds re-renders on change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, hiddenIds, hiddenIds.size]);

  useLayoutEffect(() => {
    if (restoreScrollTo.current === null || !containerRef.current || sections.length === 0) return;
    containerRef.current.scrollTop = restoreScrollTo.current;
    restoreScrollTo.current = null;
    // Only now: the refresh behaves differently when the user is at the top.
    revalidate();
  }, [sections, revalidate]);

  // Finish a jump once the day is in the list.
  useEffect(() => {
    const root = containerRef.current;
    if (!pendingDay || !root || status !== "ready") return;
    const target = sections.find(s => s.key <= pendingDay);
    if ((!target || target.key !== pendingDay) && hasMore) return; // still loading
    setPendingDay(null);
    const el = target && root.querySelector<HTMLElement>(`[data-day="${target.key}"]`);
    if (!el) return;
    const top = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top - HEADER_HEIGHT;
    const near = Math.abs(top - root.scrollTop) < SMOOTH_SCROLL_LIMIT;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollTo({ top, behavior: near && !calm ? "smooth" : "auto" });
    // Stay on the chosen day even if it's too near the end to reach the top.
    setActiveDay(target.key);
    jumpingUntil.current = performance.now() + 900;
    el.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [pendingDay, sections, status, hasMore]);

  // Follow the timeline: the day under the header is the active one, and the
  // calendar turns to its month.
  useEffect(() => {
    const root = containerRef.current;
    if (!root || status !== "ready") return;
    const observer = new IntersectionObserver(
      entries => {
        if (performance.now() < jumpingUntil.current) return;
        const hit = entries.find(e => e.isIntersecting);
        const day = hit && (hit.target as HTMLElement).dataset.day;
        if (day) setActiveDay(day);
      },
      // A thin line just below the sticky day heading.
      { root, rootMargin: `-${HEADER_HEIGHT + 56}px 0px -${Math.max(0, root.clientHeight - HEADER_HEIGHT - 58)}px 0px` },
    );
    root.querySelectorAll("[data-day]").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [sections, status]);

  // Before the first day reaches the header (at the very top) it's still the current one.
  const currentDay = activeDay && sections.some(s => s.key === activeDay) ? activeDay : sections[0]?.key ?? null;
  useEffect(() => {
    if (currentDay) setMonth(monthOf(currentDay));
  }, [currentDay]);

  const isEmpty = status === "ready" && sections.length === 0 && !hasMore;
  const allTime = useMemo(() => (overview ? summarize(overview.days, overview.titles) : null), [overview]);
  const firstDay = overview?.days[overview.days.length - 1]?.date;

  // ------------------------------------------------------------------ render

  return (
    // No padding on the scroll container itself: Chrome offsets sticky
    // children by the scroller's padding, which would float the day headings
    // 96px below the app header. Padding lives on the inner wrapper instead.
    <div id="turbo-scroll-history" ref={containerRef}
      onScroll={e => {
        if (e.target === e.currentTarget) scrollTopRef.current = e.currentTarget.scrollTop;
      }}
      className="h-full overflow-y-auto"
    >
      <div className="max-w-[84rem] mx-auto px-6 sm:px-12 pt-24 pb-24">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 mb-8">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight">Watch history</h1>
            <p className="text-[#A0AEC0] mt-1 min-h-[1.5rem]" title={ACTUAL_TIME_HINT}>
              {allTime && firstDay && allTime.daysWatched > 0 && (
                <>
                  {allTime.actual > 0 && <><strong className="text-white">{formatTotal(allTime.actual / 60)} actual</strong>, </>}
                  {formatTotal(allTime.minutes)} runtime since {parseDateKey(firstDay)?.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Filter history" className="flex bg-[#1F222A] rounded-full p-1">
              {FILTERS.map(({ value, label, icon: IconCmp }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={query.filter === value}
                  onClick={() => changeFilter(value)}
                  className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] ${
                    query.filter === value ? "bg-[#FF6B00] text-white" : "text-[#A0AEC0] hover:text-white"
                  }`}
                >
                  {IconCmp && <IconCmp size={14} aria-hidden="true" />}
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setCalendarOpen(open => !open)}
              aria-expanded={calendarOpen}
              className={`lg:hidden flex items-center gap-1.5 px-4 h-10 rounded-full text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] ${
                calendarOpen ? "bg-white/15 text-white" : "bg-[#1F222A] text-[#A0AEC0] hover:text-white"
              }`}
            >
              <CalendarDays size={16} aria-hidden="true" /> Calendar
            </button>
            <button
              type="button"
              onClick={clearAll}
              disabled={isClearing || (groups.length === 0 && !isRestricted(query))}
              className="w-10 h-10 flex items-center justify-center rounded-full text-[#A0AEC0] hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]"
              aria-label="Clear all watch history"
              title="Clear all watch history"
            >
              {isClearing ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
            </button>
          </div>
        </header>

        <div className="flex flex-col-reverse lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] gap-x-14 gap-y-10">
          <div className="min-w-0">
            {(query.media || query.search) && (
              <div className="flex flex-wrap items-center gap-2 mb-4">
                {query.media && <QueryChip label={query.media.title} clearLabel="Show every title" onClear={() => showOnly(null)} />}
                {query.search && <QueryChip label={`“${query.search}”`} clearLabel="Clear search" onClear={onClearSearch} />}
              </div>
            )}

            {newActivity && (
              <div className="sticky top-[72px] z-40 flex justify-center pointer-events-none mb-4">
                <button
                  type="button"
                  onClick={showLatest}
                  className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-full bg-[#FF6B00] text-white text-sm font-bold shadow-[0_4px_14px_rgba(255,107,0,0.4)] hover:bg-[#FF8533] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <ArrowUp size={14} aria-hidden="true" /> Show new activity
                </button>
              </div>
            )}

            {status === "loading" && <HistorySkeleton />}

            {status === "error" && (
              <div role="alert" className="flex flex-col items-center justify-center text-center py-24">
                <AlertTriangle size={56} className="text-[#FF6B00]/70 mb-5" aria-hidden="true" />
                <h2 className="text-2xl font-bold text-white mb-2">Couldn't load your watch history</h2>
                <p className="text-[#8E929C] max-w-md mb-1">Your history is safe. Something went wrong while reading it.</p>
                <p className="text-xs text-white/30 max-w-md mb-6 break-words">{errorText}</p>
                <button
                  type="button"
                  onClick={showLatest}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#FF8533] text-white font-bold transition-colors"
                >
                  <RefreshCw size={16} aria-hidden="true" /> Try again
                </button>
              </div>
            )}

            {isEmpty && (
              <EmptyHistory
                query={query}
                onReset={resetQuery}
                onSearchTmdb={onSearchTmdb}
              />
            )}

            {status === "ready" &&
              sections.map(section => (
                // A sticky heading is confined to its section's content box and gets
                // pushed up by the section's bottom edge; the spacer at the end of the
                // section is what keeps it from sliding over the last card.
                <section key={section.key} data-day={section.key} aria-label={formatDayHeading(section.key)}>
                  {/* Sticks directly under the 64px (h-16) app header; opaque so rows never show through. */}
                  <div className="sticky top-16 z-30 -mx-3 px-3 pt-4 pb-2.5 mb-1 bg-[#0D0F14] flex items-baseline justify-between gap-4">
                    <h2 tabIndex={-1} className="text-xl font-bold tracking-tight text-white focus:outline-none">{formatDayHeading(section.key)}</h2>
                    <DayTime actual={section.actual} minutes={section.minutes} />
                  </div>
                  <ul className="flex flex-col">
                    {section.groups.map(group => (
                      <li key={group.id}>
                        {group.kind === "session" ? (
                          <HistorySessionCard
                            group={group}
                            launchingId={launchingId}
                            onOpen={openEntry}
                            onPlay={playEntry}
                            onRemoveEntry={removeEntry}
                            onRemoveGroup={removeGroup}
                          />
                        ) : (
                          <HistoryEntryRow
                            entry={group.entries[0]}
                            isLaunching={launchingId === group.entries[0].episode_id}
                            onOpen={openEntry}
                            onPlay={playEntry}
                            onRemove={removeEntry}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                  {/* Spacer: gives the sticky heading room to be pushed off-screen without covering the last card. */}
                  <div aria-hidden="true" className="h-10" />
                </section>
              ))}

            {status === "ready" && hasMore && (
              <div ref={sentinelRef} className="flex justify-center items-center h-20" aria-live="polite">
                {loadMoreFailed ? (
                  <button
                    type="button"
                    onClick={() => loadMore()}
                    className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-bold transition-colors"
                  >
                    <RefreshCw size={14} aria-hidden="true" /> Couldn't load older history. Retry
                  </button>
                ) : (
                  <Loader2 size={24} className={`text-[#FF6B00] ${loadingMore ? "animate-spin" : "opacity-0"}`} aria-label="Loading older history" />
                )}
              </div>
            )}

            {status === "ready" && !hasMore && sections.length > 0 && (
              <p className="text-center text-sm text-[#8E929C] py-8">
                {isRestricted(query) ? "That's everything that matches." : "You've reached the beginning of your history."}
              </p>
            )}
          </div>

          {/* The calendar stays in view beside the timeline; in a narrow window it opens above it. */}
          <aside aria-label="Calendar" className={`min-w-0 lg:block ${calendarOpen ? "" : "hidden"}`}>
            <div className="lg:sticky lg:top-16 lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto scrollbar-hide lg:pt-4 lg:pb-8 px-1 -mx-1">
              {overview ? (
                <HistoryCalendar
                  overview={overview}
                  query={query}
                  month={month}
                  onMonthChange={setMonth}
                  activeDay={currentDay}
                  pendingDay={pendingDay}
                  onSelectDay={jumpToDay}
                  onSelectTitle={showOnly}
                />
              ) : (
                <div aria-hidden="true" className="aspect-[7/8] rounded-xl skeleton-loader" />
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

/** Large totals read better in whole hours. */
const formatTotal = (minutes: number) =>
  minutes >= 6000 ? `${Math.round(minutes / 60).toLocaleString()} hours` : formatDuration(minutes);

function DayTime({ actual, minutes }: { actual: number; minutes: number }) {
  const time = timeLabels(actual, minutes);
  return (
    <span className="flex gap-x-3 text-sm tabular-nums whitespace-nowrap" title={ACTUAL_TIME_HINT}>
      {time.actual && <span className="text-white">{time.actual}</span>}
      {time.runtime && <span className="text-[#8E929C]">{time.runtime}</span>}
    </span>
  );
}

function QueryChip({ label, clearLabel, onClear }: { label: string; clearLabel: string; onClear: () => void }) {
  return (
    <span className="flex items-center gap-1 pl-3.5 pr-1 py-1 rounded-full bg-white/10 text-sm font-bold text-white max-w-full">
      <span className="truncate font-bold text-white">{label}</span>
      <button
        type="button"
        onClick={onClear}
        aria-label={clearLabel}
        title={clearLabel}
        className="w-7 h-7 flex-shrink-0 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </span>
  );
}

function EmptyHistory({ query, onReset, onSearchTmdb }: { query: HistoryQuery; onReset: () => void; onSearchTmdb: () => void }) {
  const restricted = isRestricted(query);
  const IconCmp = restricted ? SearchX : HistoryIcon;
  const heading = query.search
    ? `Nothing in your history matches “${query.search}”`
    : query.media
      ? `No ${query.filter === "Movie" ? "movies" : "episodes"} of ${query.media.title} here`
      : query.filter === "TV" ? "No TV episodes in your history"
      : query.filter === "Movie" ? "No movies in your history"
      : "Your watch history is empty";
  return (
    <div className="flex flex-col items-center justify-center text-center py-24">
      <IconCmp size={72} strokeWidth={1.25} className="text-white/10 mb-6" aria-hidden="true" />
      <h2 className="text-2xl font-bold text-white mb-2 max-w-lg break-words">{heading}</h2>
      <p className="text-[#A0AEC0] max-w-md">
        {query.search
          ? "You can search by show, movie, episode title or a code like S1E3."
          : restricted
            ? "Show everything to see the rest of your history."
            : "Episodes and movies you play in VLC, or mark as watched, will show up here."}
      </p>
      {restricted && (
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onReset}
            className="px-5 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#FF8533] text-white font-bold transition-colors"
          >
            Show all history
          </button>
          {query.search && (
            <button
              type="button"
              onClick={onSearchTmdb}
              className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold transition-colors"
            >
              Search TMDB instead
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading watch history">
      {[3, 2].map((rows, s) => (
        <div key={s} className="mb-10">
          <div className="h-6 w-32 rounded-md skeleton-loader mb-4" />
          <div className="flex flex-col gap-3">
            {Array.from({ length: rows }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 p-3 rounded-xl ">
                <div className="w-40 aspect-video rounded-lg skeleton-loader" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-1/2 rounded skeleton-loader" />
                  <div className="h-3 w-1/3 rounded skeleton-loader" />
                  <div className="h-3 w-1/4 rounded skeleton-loader" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
