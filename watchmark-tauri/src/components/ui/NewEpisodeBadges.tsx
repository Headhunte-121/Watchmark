import { CalendarClock, FolderPlus } from "lucide-react";
import { cn } from "../../utils/cn";

interface NewEpisodeBadgesProps {
  /** Unwatched episodes (or the movie) matched to a file in the last 30 days. */
  matched: number | null | undefined;
  /** Unwatched episodes that aired in the last 30 days and have no file yet. */
  unmatched: number | null | undefined;
  isMovie?: boolean;
}

const PILL =
  "flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold shadow-md uppercase tracking-wider whitespace-nowrap";

/**
 * Poster pills for new, unwatched episodes: solid green when there is a file to
 * play, outlined when the episode has aired but isn't matched to a file yet.
 */
export function NewEpisodeBadges({ matched, unmatched, isMovie }: NewEpisodeBadgesProps) {
  const plural = (n: number) => (n === 1 ? "episode" : "episodes");
  return (
    <>
      {!!matched && (
        <div
          className={cn(PILL, "bg-emerald-600 border-emerald-600 text-white")}
          title={isMovie ? "Matched to a file recently, not watched yet" : `${matched} unwatched ${plural(matched)} matched to files recently`}
        >
          <FolderPlus className="w-3 h-3" aria-hidden="true" />
          {isMovie ? "New file" : `${matched} new ${plural(matched)}`}
        </div>
      )}
      {!!unmatched && (
        <div
          className={cn(PILL, "bg-[#141519]/90 border-emerald-500 text-emerald-300")}
          title={`${unmatched} unwatched ${plural(unmatched)} aired recently, not matched to a file yet`}
        >
          <CalendarClock className="w-3 h-3" aria-hidden="true" />
          {unmatched} aired, no file
        </div>
      )}
    </>
  );
}
