import { memo, useId, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, ChevronDown, Trash2 } from "lucide-react";
import { SafeImage } from "../ui/SafeImage";
import { formatImagePath } from "../../utils/imageFormat";
import type { HistoryEntry, HistoryGroup } from "./historyTypes";
import { ACTUAL_TIME_HINT, episodeCode, isMarkedOnly, plural, sessionRange, sessionStart, timeLabels } from "./historyFormat";
import { HistoryEntryRow } from "./HistoryEntryRow";

interface HistorySessionCardProps {
  group: HistoryGroup;
  launchingId: number | null;
  onOpen: (entry: HistoryEntry) => void;
  onPlay: (entry: HistoryEntry) => void;
  onRemoveEntry: (entry: HistoryEntry) => void;
  onRemoveGroup: (group: HistoryGroup) => void;
}

const STRIP_SIZE = 5;
const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]";

/**
 * Several episodes of one show in one sitting. Played sessions show their
 * episodes as a strip of stills in the order they were watched; episodes that
 * were only marked as watched take a single quiet line.
 */
export const HistorySessionCard = memo(function HistorySessionCard({
  group,
  launchingId,
  onOpen,
  onPlay,
  onRemoveEntry,
  onRemoveGroup,
}: HistorySessionCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const panelId = useId();
  const marked = isMarkedOnly(group);
  // Oldest first, and only what was played: marked episodes are just counted.
  const played = useMemo(() => group.entries.filter(e => e.watch_state !== "marked").reverse(), [group.entries]);
  const lead = group.entries[0];
  if (!lead) return null;

  // Keep one tile free for "+N" when they don't all fit.
  const strip = played.length > STRIP_SIZE ? played.slice(0, STRIP_SIZE - 1) : played;
  const hiddenCount = played.length - strip.length;
  const markedCount = group.entries.length - played.length;
  const time = timeLabels(group.actual_seconds, group.watched_minutes);

  return (
    <div className="group/session relative -mx-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.04] transition-colors">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsOpen(o => !o)}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className={`flex flex-1 min-w-0 items-center gap-4 text-left rounded-lg ${FOCUS}`}
        >
          <span className="w-[4.5rem] flex-shrink-0 text-sm text-[#8E929C] tabular-nums">
            {!group.is_legacy && lead.formatted_time}
          </span>
          {marked ? (
            <span className="flex flex-1 min-w-0 items-center gap-2 text-sm text-[#8E929C]">
              <Check size={14} className="flex-shrink-0" aria-hidden="true" />
              <span className="truncate text-[#8E929C]">
                Marked {plural(group.episode_count, "episode")} of <span className="text-[#C5CAD3]">{group.show_title}</span> as watched
              </span>
            </span>
          ) : (
            <span className="flex-1 min-w-0">
              <span className="flex items-baseline justify-between gap-4">
                <span className="text-base font-bold text-white truncate">{group.show_title}</span>
                <span className="flex-shrink-0 text-sm text-white tabular-nums" title={ACTUAL_TIME_HINT}>{time.actual ?? time.runtime}</span>
              </span>
              <span className="flex items-baseline justify-between gap-4 mt-0.5">
              <span className="block min-w-0 text-sm text-[#A0AEC0] truncate">
                {plural(played.length, "episode")}, {sessionRange(played)}
                {!group.is_legacy && <span className="text-[#8E929C]">, from {sessionStart(group)}</span>}
                {markedCount > 0 && <span className="text-[#8E929C]">, {markedCount} more marked as watched</span>}
              </span>
              {time.actual && <span className="flex-shrink-0 text-sm text-[#8E929C] tabular-nums">{time.runtime}</span>}
              </span>
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onRemoveGroup(group)}
          className={`w-9 h-9 flex-shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover/session:opacity-100 focus-visible:opacity-100 transition ${FOCUS}`}
          aria-label={`Remove these ${group.show_title} episodes from history`}
          title="Remove all of these from history"
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => setIsOpen(o => !o)}
          className="w-10 h-10 flex-shrink-0 flex items-center justify-center text-white/50 hover:text-white"
        >
          <ChevronDown size={20} className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>
      </div>

      {!marked && !isOpen && (
        <ul className="mt-2.5 ml-[5.5rem] grid grid-cols-5 gap-2">
          {strip.map(entry => (
            <li key={entry.hist_id}>
              <button
                type="button"
                onClick={() => onOpen(entry)}
                title={`${episodeCode(entry)}  ${entry.ep_title || `Episode ${entry.ep_num}`}, ${entry.formatted_time}`}
                aria-label={`Open ${group.show_title}, ${episodeCode(entry)}`}
                className={`group/still relative block w-full aspect-video overflow-hidden rounded-md bg-[#1F222A] ${FOCUS}`}
              >
                <SafeImage
                  srcPath={entry.still_path || entry.backdrop_path ? formatImagePath(entry.still_path || entry.backdrop_path, "w300") : ""}
                  type="backdrop"
                  title=""
                  altText=""
                  loading="lazy"
                  className="w-full h-full object-cover transition-opacity group-hover/still:opacity-80"
                />
                <span className="absolute z-20 inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 to-transparent" aria-hidden="true" />
                <span className="absolute z-20 left-2 bottom-1 text-xs font-bold text-white tabular-nums">
                  {entry.season_num === 0 ? "Special" : `E${entry.ep_num}`}
                </span>
                {entry.watch_state === "partial" && entry.progress_percent > 0 && (
                  <span className="absolute z-20 bottom-0 left-0 h-0.5 bg-[#FF6B00]" style={{ width: `${entry.progress_percent}%` }} aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
          {hiddenCount > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                aria-label={`Show all ${group.episode_count} episodes`}
                className={`block w-full aspect-video rounded-md bg-white/[0.06] hover:bg-white/10 text-sm font-bold text-white tabular-nums transition-colors ${FOCUS}`}
              >
                +{hiddenCount}
              </button>
            </li>
          )}
        </ul>
      )}

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
            className="overflow-hidden -mx-3"
          >
            <div className="pt-2 px-6">
              {group.entries.map(entry => (
                <HistoryEntryRow
                  key={entry.hist_id}
                  entry={entry}
                  nested
                  isLaunching={launchingId === entry.episode_id}
                  onOpen={onOpen}
                  onPlay={onPlay}
                  onRemove={onRemoveEntry}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
