import { invoke } from "@tauri-apps/api/core";
import { logger } from "./logger";

/** For commands that import a title with all its seasons. Longer than the backend's own limit. */
export const IMPORT_TIMEOUT_MS = 16 * 60 * 1000;

/** Message for the seasons an import returned as missing. */
export function missingSeasonsMessage(seasons: number[]): string {
  const names = seasons.map(n => (n === 0 ? "the specials" : `season ${n}`));
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `Everything was added except ${list}, which couldn't be downloaded. Press Refresh Data on the show's page to try again.`;
}

/**
 * A wrapper around Tauri's invoke that enforces a strict timeout.
 *
 * @param cmd The tauri command name
 * @param args The arguments to pass to the command
 * @param timeoutMs The maximum amount of time to wait in milliseconds (default: 15000)
 * @returns Promise that resolves to the command result
 */
export async function invokeWithTimeout<T>(
  cmd: string,
  args?: Record<string, unknown>,
  timeoutMs: number = 15000
): Promise<T> {
  let timeoutId: number;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error(`[IPC Timeout] Command '${cmd}' exceeded ${timeoutMs}ms limit.`));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([
      invoke<T>(cmd, args),
      timeoutPromise
    ]);
    return result as T;
  } catch (error: any) {
    logger.error(`Error in invokeWithTimeout for ${cmd}`, error);

    // Structured backend errors ({ type, code, message }) carry a readable
    // message; show that instead of raw JSON in toasts.
    let errMessage =
      error instanceof Error ? error.message
      : typeof error === "string" ? error
      : error && typeof error === "object" && typeof error.message === "string" ? error.message
      : JSON.stringify(error);

    // Specifically catch Data Mismatches or bounds issues and highlight them
    if (errMessage.includes("Data Mismatch") || errMessage.includes("out of range")) {
      logger.warn(`[IPC Type Mismatch Warning] -> ${cmd}: ${errMessage}`);
      errMessage = `Backend mismatch: ${errMessage}`;
    }

    throw errMessage;
  } finally {
    clearTimeout(timeoutId!);
  }
}
