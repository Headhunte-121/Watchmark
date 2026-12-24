import { invoke } from "@tauri-apps/api/core";
import { useTaskStore } from "../store/useTaskStore";
import { invokeWithTimeout } from "./ipc";
import { logger } from "./logger";
import { toast } from "./toast";

/** Lets the Dashboard load first: a scan keeps the database busy. */
const STARTUP_DELAY_MS = 3000;

let hasRun = false;

/**
 * Scans the auto-scan folder once per launch, if "Auto-Scan on Boot" is on.
 * Uses the last scanned folder until a dedicated one is chosen in Settings.
 * Only speaks up when it found something or the folder can't be read.
 */
export async function runStartupScan(onMatched: () => void) {
  if (hasRun) return;
  hasRun = true;

  let directory = "";
  try {
    const settings = await invoke<{ auto_scan_on_boot: boolean; auto_scan_path?: string; last_scanned_path?: string }>("get_settings");
    directory = settings.auto_scan_path || settings.last_scanned_path || "";
    if (!settings.auto_scan_on_boot || !directory) return;
  } catch (e) {
    logger.error("Startup scan: failed to read settings", e);
    return;
  }

  await new Promise((resolve) => setTimeout(resolve, STARTUP_DELAY_MS));
  const { isScanning, setScanning } = useTaskStore.getState();
  if (isScanning) return; // the user already started one

  setScanning(true);
  try {
    // Matches the backend's 5-minute limit.
    const res = await invokeWithTimeout<{ auto_matched_count: number; unmatched_count: number }>(
      "run_scan_directory",
      { directory },
      300000,
    );
    if (res.auto_matched_count > 0 || res.unmatched_count > 0) toast.scanComplete(res);
    if (res.auto_matched_count > 0) onMatched();
  } catch (e) {
    logger.error("Startup scan failed", e);
    toast.error(`Couldn't scan ${directory} at startup. Check that the folder exists and its drive is connected.`, { duration: 8000 });
  } finally {
    setScanning(false);
  }
}
