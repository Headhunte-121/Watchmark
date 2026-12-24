import { AlertTriangle, RefreshCw } from "lucide-react";

interface LoadErrorProps {
  /** What couldn't be loaded, as in "Couldn't load the dashboard". */
  title: string;
  detail?: string;
  onRetry: () => void;
}

/** Shown instead of a page's content when loading it failed. */
export function LoadError({ title, detail, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" className="flex h-full min-h-[60vh] flex-col items-center justify-center text-center px-8">
      <AlertTriangle size={56} className="text-[#FF6B00]/70 mb-5" aria-hidden="true" />
      <h2 className="text-2xl font-bold text-white mb-2">{title}</h2>
      <p className="text-[#8E929C] max-w-md mb-6 break-words">{detail || "Your library is safe. Something went wrong while reading it."}</p>
      <button
        type="button"
        onClick={onRetry}
        className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#FF8533] text-white font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <RefreshCw size={16} aria-hidden="true" /> Try again
      </button>
    </div>
  );
}
