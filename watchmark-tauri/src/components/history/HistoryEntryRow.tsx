import { memo } from "react";
import { Check, ChevronRight, Loader2, Play, RotateCcw, Trash2 } from "lucide-react";
import { SafeImage } from "../ui/SafeImage";
import { formatImagePath } from "../../utils/imageFormat";
import type { HistoryEntry } from "./historyTypes";
import { ACTUAL_TIME_HINT, episodeCode, formatClock, isMovie, measuredDetails, timeCapsuleLabel, timeLabels } from "./historyFormat";

interface HistoryEntryRowProps {
  entry: HistoryEntry;
  /** Inside an opened session: smaller, and without repeating the show's name. */
  nested?: boolean;
  isLaunching: boolean;
  onOpen: (entry: HistoryEntry) => void;
  onPlay: (entry: HistoryEntry) => void;
  onRemove: (entry: HistoryEntry) => void;
}

const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]";

function PlayState({ entry }: { entry: HistoryEntry }) {
  if (entry.watch_state === "completed") {
    return (
      <span className="flex items-center gap-1 text-emerald-400">
        <Check size={13} strokeWidth={3} aria-hidden="true" /> Watched
      </span>
    );
  }
  if (entry.watch_state === "marked") return <span className="text-[#8E929C]">Marked as watched</span>;
  if (entry.watch_state === "archived") return <span className="text-[#8E929C]">Added from an earlier time</span>;
  // Where this play stopped, from its own completion ratio.
  const stoppedAt = Math.round((entry.progress_percent / 100) * entry.runtime * 60);
  return stoppedAt > 0 ? (
    <span className="text-[#FF8533] tabular-nums">Stopped at {formatClock(stoppedAt)} ({entry.progress_percent}%)</span>
  ) : (
    <span className="text-[#8E929C]">Started</span>
  );
}

export const HistoryEntryRow = memo(function HistoryEntryRow({
  entry,
  nested = false,
  isLaunching,
  onOpen,
  onPlay,
  onRemove,
}: HistoryEntryRowProps) {
  const movie = isMovie(entry.media_type);
  const capsule = timeCapsuleLabel(entry.time_capsule);
  const time = timeLabels(entry.actual_seconds, entry.watched_minutes);
  const canResume = !!entry.file_path && !movie && entry.resume_position > 0 && entry.watch_state === "partial";
  const playLabel = canResume ? `Resume at ${formatClock(entry.resume_position)}` : "Play in VLC";
  const thumb = entry.still_path || entry.backdrop_path || entry.poster_path;
  const episodeTitle = entry.ep_title || `Episode ${entry.ep_num}`;
  const title = nested && !movie ? episodeTitle : entry.show_title;

  // Not something that was watched at this time, so it only takes a quiet line.
  if (!nested && entry.watch_state === "marked") {
    return (
      <div className="group/row flex items-center gap-2 -mx-3 px-3 rounded-xl hover:bg-white/[0.04] transition-colors">
        <button
          type="button"
          onClick={() => onOpen(entry)}
          className={`flex flex-1 min-w-0 items-center gap-4 py-2.5 text-left rounded-lg ${FOCUS}`}
        >
          <span className="w-[4.5rem] flex-shrink-0 text-sm text-[#8E929C] tabular-nums">{entry.formatted_time}</span>
          <span className="flex flex-1 min-w-0 items-center gap-2 text-sm text-[#8E929C]">
            <Check size={14} className="flex-shrink-0" aria-hidden="true" />
            <span className="truncate text-[#8E929C]">
              Marked <span className="text-[#C5CAD3]">{entry.show_title}</span>{movie ? "" : ` ${episodeCode(entry)}`} as watched
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onRemove(entry)}
          className={`w-9 h-9 flex-shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 transition ${FOCUS}`}
          aria-label={`Remove ${title} from history`}
          title="Remove from history"
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
        <span className="w-10 flex-shrink-0" aria-hidden="true" />
      </div>
    );
  }

  const detail = movie ? "Movie" : nested ? episodeCode(entry) : `${episodeCode(entry)}  ${episodeTitle}`;

  return (
    <div className="group/row relative flex items-center gap-2 -mx-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.04] transition-colors">
      <button
        type="button"
        onClick={() => onOpen(entry)}
        className={`flex flex-1 min-w-0 items-center gap-4 text-left rounded-lg ${FOCUS}`}
        aria-label={`Open ${entry.show_title}${movie ? "" : `, ${episodeCode(entry)}`}`}
      >
        <span className="w-[4.5rem] flex-shrink-0 text-sm text-[#8E929C] tabular-nums">
          {!entry.is_legacy && entry.formatted_time}
          {entry.is_utc_fallback && !entry.is_legacy && (
            <span className="block text-xs text-[#8E929C]" title="Your time zone couldn't be detected, so times are in UTC.">UTC</span>
          )}
        </span>

        <span className={`relative block flex-shrink-0 overflow-hidden rounded-lg bg-[#1F222A] aspect-video ${nested ? "w-28" : "w-40"}`}>
          <SafeImage
            srcPath={thumb ? formatImagePath(thumb, "w500") : ""}
            type="backdrop"
            title={entry.show_title}
            altText=""
            loading="lazy"
            className="w-full h-full object-cover"
          />
          {entry.watch_state === "partial" && entry.progress_percent > 0 && (
            <span className="absolute z-20 bottom-0 inset-x-0 h-1 bg-black/60" aria-hidden="true">
              <span className="block h-full bg-[#FF6B00]" style={{ width: `${Math.min(100, Math.max(3, entry.progress_percent))}%` }} />
            </span>
          )}
        </span>

        <span className="flex-1 min-w-0">
          <span className={`block font-bold text-white truncate ${nested ? "text-sm" : "text-base"}`}>{title}</span>
          <span className="block text-sm text-[#A0AEC0] truncate mt-0.5">{detail}</span>
          <span className="flex items-center gap-x-4 gap-y-0.5 flex-wrap text-xs mt-1.5">
            <PlayState entry={entry} />
            {(time.actual || time.runtime) && (
              <span className="flex gap-x-2 text-[#8E929C] tabular-nums" title={measuredDetails(entry) ?? ACTUAL_TIME_HINT}>
                {time.actual && <span className="text-[#C5CAD3]">{time.actual}</span>}
                {time.runtime && <span className="text-[#8E929C]">{time.runtime}</span>}
              </span>
            )}
            {entry.play_count > 1 && <span className="text-[#8E929C] tabular-nums">Opened {entry.play_count} times</span>}
            {capsule && !nested && (
              <span className={capsule.tone === "early" ? "text-blue-400" : capsule.tone === "premiere" ? "text-[#FF8533]" : "text-[#8E929C]"}>
                {capsule.text}
              </span>
            )}
          </span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => onRemove(entry)}
        className={`w-9 h-9 flex-shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 transition ${FOCUS}`}
        aria-label={`Remove ${title} from history`}
        title="Remove from history"
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>

      {entry.file_path ? (
        <button
          type="button"
          disabled={isLaunching}
          onClick={() => onPlay(entry)}
          className={`w-10 h-10 flex-shrink-0 rounded-full bg-white/[0.06] hover:bg-[#FF6B00] text-white/80 hover:text-white flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-wait ${FOCUS}`}
          aria-label={playLabel}
          title={playLabel}
        >
          {isLaunching ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : canResume ? (
            <RotateCcw size={16} aria-hidden="true" />
          ) : (
            <Play size={16} className="ml-0.5 fill-current" aria-hidden="true" />
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onOpen(entry)}
          className={`w-10 h-10 flex-shrink-0 rounded-full flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors ${FOCUS}`}
          aria-label="No local file. Open details"
          title="No local file linked. Open details"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
});
