import { useEffect } from "react";
import { RotateCcw, X } from "lucide-react";

export interface IgnoredGroup {
  group_key: string;
  file_count: number;
  ignored_at: number;
}

interface RemovedTitlesModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: IgnoredGroup[];
  /** Restores one title, or all of them when called with null. */
  onRestore: (groupKey: string | null) => void;
}

/** Titles removed from the Inbox, each with a way to bring it back. */
export function RemovedTitlesModal({ isOpen, onClose, groups, onRestore }: RemovedTitlesModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="removed-titles-heading"
        className="w-full max-w-lg bg-[#1F222A] border border-white/10 rounded-2xl shadow-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 id="removed-titles-heading" className="text-xl font-bold text-white">Removed from Inbox</h2>
          <button autoFocus onClick={onClose} aria-label="Close" className="p-2 text-gray-400 hover:text-white rounded-lg transition-colors">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      <p className="text-sm text-gray-400 mb-4">
        Scans skip these titles, including new files for them. Restore a title to see it in the Inbox again.
      </p>
      {groups.length === 0 ? (
        <p className="text-gray-500 py-6 text-center">Nothing is removed.</p>
      ) : (
        <>
          <ul className="max-h-[50vh] overflow-y-auto flex flex-col gap-2">
            {groups.map((g) => (
              <li key={g.group_key} className="flex items-center justify-between gap-4 bg-black/20 rounded-lg px-4 py-3">
                <div className="min-w-0">
                  <p className="text-white font-bold truncate" title={g.group_key}>{g.group_key || "Unnamed files"}</p>
                  <p className="text-xs text-gray-500">
                    {g.file_count} {g.file_count === 1 ? "file" : "files"} · removed {new Date(g.ignored_at * 1000).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => onRestore(g.group_key)}
                  aria-label={`Restore ${g.group_key}`}
                  className="flex items-center gap-2 px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-sm font-bold rounded-lg transition-colors shrink-0"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Restore
                </button>
              </li>
            ))}
          </ul>
          {groups.length > 1 && (
            <button
              onClick={() => onRestore(null)}
              className="mt-4 w-full py-3 bg-white/10 hover:bg-white/20 text-white font-bold rounded-lg transition-colors"
            >
              Restore all
            </button>
          )}
        </>
      )}
      </div>
    </div>
  );
}
