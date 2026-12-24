# Changelog

All notable changes to the WatchMark Media Tracker project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Fixed
* **Library that can't be loaded**: if reading your TV shows or movies fails, the page now says so and offers **Try again**, instead of claiming your library is empty.
* **Advanced Logging Control**: the log level you pick for a single module in Settings now takes effect. Before, only the overall level did.
* **Shortcut already in use**: when another program is using `Ctrl+Shift+S` or `Ctrl+Shift+H`, the notification now says so in plain words.
* The magnifier icon in the search box is visible again.
* Settings now shows the credit that TMDB asks apps to display.

## [1.2.4] - 2026-12-24

### Added
* **Actual watching time**: History and the Dashboard now show two numbers, the time you really spent watching (**actual**) and the length of the episodes you played (**runtime**). A break of up to 10 minutes counts as watching; a longer pause, or leaving VLC paused in the background, doesn't. For your existing history the actual time is estimated from when each play started and ended.
* **Detailed measurements for every new play**: WatchMark records each part of a file you watched, with skips, rewatched scenes, pauses and playback speed. Hover over the times in History to see how much of an episode you saw and how long it was paused. These stay on your PC like the rest of your history.

### Changed
* Progress is saved every minute while you watch instead of every 5 minutes.
* Unmarking an episode only takes back the entry that marking it made. What you really watched in VLC stays in your history.
* The font is part of the app now instead of being downloaded on first start.

### Removed
* The **Factory Reset** button in Settings, which only said it wasn't available.

### Fixed
* The Dashboard's **Hours Watched** counted every play, and everything marked as watched, at full length, which could more than double the number. It now matches History.
* The Dashboard's **Shows Tracked** showed how many titles you had completed. It now counts your shows.
* **Four settings had no effect** and now work: **Auto-complete Threshold**, **Binge Grouping**, **Auto-Resume** and **Language**. With another language, descriptions TMDB hasn't translated are shown in English.
* Adding a show could silently leave out a season that failed to download. WatchMark now tries again, and tells you which season is missing if it still fails.
* An error page from TMDB could be read as an empty season, or as a show called "Unknown Title".
* A restore that failed still said "Library restored". You're now told that it failed and why.
* A firewall blocking WatchMark was reported as an invalid TMDB key, and stopped everything that uses TMDB until a restart.
* Episodes airing today counted as unaired, and couldn't be played, until midnight in London.
* If the Dashboard or a title couldn't be loaded, it kept loading forever. You now get a message and a **Try again** button.
* A crash while saving settings could reset all of them.
* A background update that couldn't be saved still announced a new season.
* After cancelling a paused scan, the next scan looked paused.

### Security
* The window can no longer read files itself or start programs, which it never needed.

## [1.2.3] - 2026-12-24

### Added
* **New episode tags**: posters in the libraries and in Recently Added show how many new, unwatched episodes a title has. A solid green tag (**3 new episodes**) means they're matched to files and ready to play; an outlined tag (**2 aired, no file**) means they've aired but aren't matched to a file yet. An episode counts until you watch it, or for 30 days. This replaces the **New files** tag, which disappeared after 24 hours.
* **Removed titles stay removed**: titles you remove from the Inbox, one at a time or with **Clear Inbox**, no longer come back on the next scan, and neither do new files for them. The new **Removed** button in the Inbox lists them so you can restore one or all.
* **Auto-Scan Folder** in **Settings → Scanner**: choose the folder to scan when WatchMark starts. Until you choose one, the last folder you scanned is used.
* **History calendar**: a month view beside your history shows the poster of what you watched most each day. Click a day to jump to it, however far back it is. Below it are the month's totals and most watched titles; click a title to see only its history. In a narrow window it opens from a **Calendar** button.
* **Search your history** from the search box at the top while you're on the History tab: by show, movie, episode title or a code like `S1E3`.

### Changed
* **Watch History has a new look**: several episodes watched in one sitting show as a strip of episode images, and things you only marked as watched take a single quiet line so what you played stands out.
* Time watched in History no longer counts episodes that were only marked as watched.

### Fixed
* **Auto-Scan on Boot** did nothing when it was turned on. It now scans at startup, and tells you only if it found something or couldn't read the folder.
* Removing a title from the Inbox could be lost if you closed WatchMark within 5 seconds. It's now saved straight away, and **Undo** restores it.
* Finishing an episode and briefly reopening it made History show it as barely started. It now shows as watched.
* Returning to History from a title took you back to the top instead of where you were.
* **Finished episodes weren't marked as watched until you closed VLC.** WatchMark now notices when an episode reaches its end, even if the VLC window stays open.
* **Closing WatchMark while VLC was playing lost your place.** Your progress is now saved first.
* Opening an episode for a moment left it marked as "Watching" and could overwrite your saved position. A session too short to count now changes nothing.
* **Long shows could stop importing part-way** with "Task Timed Out", because everything had to download within 15 seconds (since 1.2.2).
* **Files could be matched to the wrong show** when one title contains another, such as *Ted* and *Ted Lasso*. The scanner now picks the best match and compares whole words.
* Files you linked by hand could come back in the Inbox after a scan. Linking a file that already belongs to another episode now says which one.
* The round **Back** arrow on show pages did nothing.
* **Mark Season Watched** also marked episodes that haven't aired yet.
* On show pages, the watched count drifted after marking episodes and included specials, **Play Next** kept offering an episode you had just marked as watched, and the season tab jumped back whenever VLC closed.
* Changed air dates weren't picked up for episodes that already had one. Dates you edited yourself are still kept.
* The background show update forgot that it had run, so it checked every show at every start, and it could undo settings you changed while it was running.
* Search could show the results of an earlier search, and kept retrying in a loop when loading more results failed.
* Running a scan from Settings could undo other changes you hadn't saved yet.
* Closing WatchMark while it was minimised lost its window size and position.
* The tray's **Resume Last Show** replayed the last episode even if you had finished it. It now continues with the next one, and tells you if it can't.
* The tray's **Check for Updates** always said you were up to date. It now shows your version and opens the latest release.
* WatchMark could rarely hit a "database is locked" error while opening its database.

## [1.2.2] - 2026-12-15

### Added
* **Recently Matched** sort in the TV and movie libraries: titles whose files you linked most recently come first, and titles with files linked in the last 24 hours carry a **New files** tag, so you can see what an Inbox session or folder scan just added.
* **New Season badges**: Shows whose next season (season 2 or later) premiered in the last 30 days now carry an orange **New Season** badge on their posters in the TV library and the Dashboard's Recently Added row, and that season's tab is marked **New** on the show page.
* **Help when TMDB is blocked**: WatchMark now tells the difference between being offline and TMDB being blocked on your network (which some internet providers, such as Jio, do). When TMDB is blocked, a message suggests turning on Cloudflare WARP or using 1.1.1.1 as your DNS, with a **Retry** button and a link to WARP.

### Changed
* **Offline detection** now checks TMDB itself, not just general internet access, and rechecks every 15 seconds while there's a problem, so it notices quickly when the connection comes back.
* While TMDB can't be reached, actions that need it fail straight away with a clear explanation instead of waiting through long timeouts.

### Fixed
* **Libraries showed only 50 titles**: the TV and movie libraries now load every title, and search and filters work across all of them.
* **Season "Refresh data" button**: it called a backend command that didn't exist, so it always failed. It now re-downloads that season's episode titles, descriptions, runtimes, images and air dates from TMDB, keeping air dates you edited yourself and your watched status.
* **"In Library" badges in Search** now appear on titles you already have; they depended on the same missing kind of command.
* The "Library restored" message after restoring a backup now shows the right number of titles.
* The background show update kept retrying every show when TMDB was unreachable, then waited 12 hours before trying again. It now pauses while TMDB is unreachable and runs as soon as it's reachable again.
* Images that failed to download are retried as soon as TMDB is reachable again, and ones that fail twice are no longer dropped from the retry queue.
* Some error messages showed raw technical text such as `{"code":"OFFLINE",...}` instead of a readable message.
* **"VLC Authentication Error" when pressing Play while another episode was playing**: WatchMark read VLC's start-up messages and treated any line containing the word "error" as a failure. VLC prints harmless ones (for example about audio), so WatchMark closed the new VLC and showed this error. Launch success is now judged by whether VLC actually starts and responds.
* **Slow Play button**: pressing Play no longer waits up to 2 seconds before responding; VLC opens in the background.
* Switching episodes no longer reports the closed episode as "Playback interrupted", and a session can no longer lose progress tracking because the previous one was closed.
* If VLC is playing but WatchMark can't read its progress, or VLC closes before playback starts, you now get a message explaining it instead of nothing happening.
* **Quitting from the tray** now closes WatchMark properly, like closing the window: running scans stop, pending changes are saved and the window position is remembered. Before, it exited immediately.
* When adding a show, searching TMDB or scanning a folder takes too long and times out, that work is now actually stopped. Before, WatchMark reported the timeout but the work carried on in the background and could still change your library afterwards.

### Security
* WatchMark can now read files only from its own data folder and the folders you scan. Before, its internal file access reached every file on your drives.

## [1.2.1] - 2026-11-08

### Added
* **Remove from History**: Remove a single play or a whole binge session from your watch history, with a 5-second **Undo**. Watched status and resume points are not affected.
* **Clear History**: Clear your entire watch history after a confirmation prompt.
* **History Filters**: Filter the timeline by All, TV Shows or Movies.
* **New Activity Prompt**: If you watch something while scrolled down in History, a "New activity" pill lets you jump to the latest entries instead of losing your place.
* **Crash Recovery Screens**: If a page fails to display, WatchMark now shows a recovery panel with **Try again** and **Reload app** instead of a blank window, and the rest of the app keeps working. The error is written to `WatchMark.log`.
* **Backup Retention Setting**: Choose how many automatic backups to keep (1–50) in **Settings → System**. The default is now 5 (previously a fixed 3).

### Changed
* **Watch History Redesign**: The timeline is now a single-column list grouped by day, with daily totals, 16:9 thumbnails, clear Watched / Marked as watched / Archived / in-progress states, and a play count for repeat plays.
* Day headings in History stay pinned directly under the top bar while you scroll.
* The top bar now darkens as you scroll on every page, so content no longer shows through behind the search bar.
* Older dates in History now include the year.

### Fixed
* **Blank window on startup**: The app could open to an empty dark window as soon as the Dashboard finished loading. Fixed.
* **Backup integrity**: Every database backup now gets a SHA-256 checksum file. When you restore a backup that has one, WatchMark verifies it first and refuses a damaged or altered backup instead of replacing your library with it.
* **Watch progress not saved to History**: Plays recorded from VLC always showed 0% and were never marked as watched in History, and abandoned plays (closed within the first seconds) were never cleaned up. Completion is now recorded when you close VLC.
* History stopped loading older entries after the first page; the full history now loads as you scroll.
* Binge sessions no longer split in two at page boundaries.
* Day headings in History floated in the middle of the list and covered entries.
* The **Archived** badge never appeared, and archived entries could be wrongly grouped with each other.
* A single entry with missing data (such as an unknown runtime) could stop the whole History tab from loading.
* History now refreshes after you finish watching in VLC or delete a show, and shows a clear error with **Try again** instead of an empty page if loading fails.

> **Note on existing history:** plays recorded before 1.2.1 show 0% progress because of the bug above. Their real progress was never saved and can't be recovered automatically.

## [1.2.0] - 2026-09-26

### Added
* **Intelligent Hero Spotlight Recommendation Engine**: 8-dimensional weighted candidate scoring algorithm prioritizing paused in-progress shows, newly aired episodes, and season finales with dynamic library fallback backfill and slide counters.
* **BingeBlock Accordion Timeline**: Dedicated interactive accordion components (`BingeBlock.tsx`) grouping consecutive watch events with fluid Framer Motion auto-height animations.
* **Midnight Crossover Detection**: Dynamic epoch timestamp calculations identifying binge sessions that span past midnight, automatically rendering a `<Moon />` indicator.
* **Distinct Show Session Isolation**: Auto-chains consecutive episodes watched within 6 hours (< 21,600s), but immediately terminates and mints a new session ID if the user switches to a different show.
* **DOM Virtualization (`VirtualPoster`)**: High-performance `IntersectionObserver` windowing engine that unmounts off-screen poster elements, enabling smooth 60 FPS scrolling across 1,000+ media titles with low memory footprint.
* **Edge-to-Edge Hero Banner**: 450px cinematic hero banner with multi-stop diagonal gradient fades and instant **Resume** actions.
* **Global Quick Search**: Floating dark-glass search input in the top navigation bar with instant client-side filtering across Dashboard rows and Library grids.
* **Accessibility & Power Optimizations**: Integrated `useReducedMotion` hooks so heavy layout transitions instantaneously drop to 0s when OS battery-saver or reduced-motion flags are active.
* **Upcoming Airings Row**: Dashboard row listing the next scheduled episodes of your tracked shows, with "Airing Today" highlights.
* **New Season Alerts**: Dismissible Dashboard banner announcing when a tracked show gets a new season.
* **Background Episode Sync**: Shortly after launch, WatchMark checks TMDB for new seasons, newly scheduled episodes and changed air dates on your tracked shows.

### Changed
* **History Data Transfer Object**: Standardized DTO payload key to `ui_type` (`"SINGLE"` vs `"BINGE"`), eliminating potential SQL and JavaScript reserved keyword collisions.
* **Season Tab Layout**: Evolved season tabs from flex-wrapped buttons into a single-line horizontal pill-style momentum scrolling row.
* **Rating Pill Badges**: Standardized rating badge positioning and styling with frosted dark backing (`bg-[#0D0F14]/60 backdrop-blur-md`) and tabular numeral alignment.

### Fixed
* **WebView2 70.3% GPU Compositor Spike**: Resolved critical idle GPU load in WebView2 by eliminating continuous infinite scale transforms beneath CSS `backdrop-filter: blur(...)` layers in `SafeImage.tsx`. Replaced with static hardware fade-ins, dropping idle GPU to **0.0% – 1.0%**.
* **Hero Spotlight CSS Repaints**: Replaced infinite `animate-pulse` on spotlight tags with high-contrast static neon styling, eliminating compositor redraw cycles over blurred backdrop banners.
* **Cascading Delete Safety**: Shifted media deletions completely to atomic SQLite `ON DELETE CASCADE` triggers, preventing orphaned episode records.
* **VLC Argument Parsing**: Automatically strips Windows verbatim prefixing (`\\?\`) before passing file paths to VLC to prevent URI encoding crashes.
* **Synopsis Overflow Safety**: Truncates show and episode overviews to 10,000 characters before database insertion to prevent IPC payload lockups on edge cases.


---

## [1.1.0] - 2026-08-15

### Added
* **Smart Media File Scanner**: Multi-threaded recursive directory traversal using Rust's `walkdir` and multi-pattern regex matching (`S01E01`, `1x01`, `Ep 01`, etc.).
* **Windows Long Path & Shortcut Support**: Full compatibility with deep paths via Windows `\\?\` prefixing and automatic Windows shortcut (`.lnk`) resolution using `parselnk`.
* **Persistent Triage Inbox**: Unmatched media files are parsed and grouped by extracted title into a dedicated triage UI for 1-click matching or manual linking.
* **Custom Streaming Protocol (`watchmark://`)**: Native asynchronous URI protocol supporting Range header parsing and percent-decoded streaming to bypass WebView local-asset restrictions.
* **Database Backup & Restore**: One-click in-app database backups with SHA-256 integrity verification, automated backup rotation, and safe restore routines.
* **Database Optimization Engine**: Integrated SQLite `VACUUM` and `PRAGMA optimize` maintenance tools to maintain lightning-fast queries.
* **OS Credential Manager (Keyring)**: Secure storage of TMDB API keys in the Windows Credential Manager, macOS Keychain, or Linux Secret Service, with fallback to `TMDB_API_KEY` environment variables.
* **System Tray & Global Hotkeys**: Native system tray integration with quick-action triggers (Scan Directory, Check for Updates) and global keyboard shortcuts (`Ctrl + Shift + S`).

### Changed
* **Chunked Scanner Streaming**: Scanner emits batches of 50 files (`scan-match-batch`) over the Tauri event bus to eliminate memory spikes during initial scans of large libraries.
* **Centralized Async IPC Hook**: All Tauri backend invocations migrated to `useAsyncInvoke` for standardized timeout handling, retry logic, and toast alerts.

### Fixed
* **SQLite PRAGMA Panic**: Fixed database connection initialization by updating PRAGMAs (`journal_mode = WAL;`) using `conn.pragma_update` rather than `conn.execute`.
* **Corrupted Settings Auto-Repair**: Defensive deserialization resets invalid or malformed JSON settings to defaults without application crashes.

---

## [1.0.0] - 2026-08-01

### Added
* **Tauri 2.0 Architectural Overhaul**: Complete migration from legacy Python/CustomTkinter to a pure Rust backend and React 19 + TypeScript + Tailwind CSS frontend.
* **Zero-CPU VLC Background Telemetry**: Asynchronous child process management using `tokio::process::Command` and `tokio::select!` event loops that consume zero background CPU while watching.
* **Dynamic VLC Port Probing**: Automatically detects free local ports between 8080 and 8090 and generates cryptographic one-time HTTP passwords for secure VLC telemetry.
* **Smart Playhead Resumption**: Tracks exact playhead position in seconds (`last_position`) and resumes playback seamlessly using VLC's `--start-time` flag.
* **Intelligent Completion Thresholds**: Automatically logs episodes as completed and increments rewatch counts when watched past 90% or within 120s of the credits.
* **Relational SQLite Storage**: Multi-table schema (`Media`, `Episodes`, `Local_Files`, `History`, `Unmatched_Files`) running in Write-Ahead Logging mode (`PRAGMA journal_mode = WAL;`).
* **Evolutionary Migrations**: Safe `ALTER TABLE` transactional migration system ensuring seamless schema updates without data loss.
* **Apple TV / Plex Cinema Aesthetic**: Dark-mode visual system (`#0D0F14`), translucent glassmorphism (`bg-[#1F222A]/60` with `backdrop-blur-md`), and signature VLC Orange accents (`#FF6B00`).
* **Universal TMDB Integration**: Asynchronous TMDB v3 API client with exponential backoff retries (`reqwest-retry`) and local offline poster/backdrop caching.

---

<div align="center">
  <sub>WatchMark Media Tracker • Built with Tauri, Rust, and React</sub>
</div>
