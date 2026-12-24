# Changelog

All notable changes to the WatchMark Media Tracker project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
* **New Season badges**: Shows whose next season (season 2 or later) premiered in the last 30 days now carry an orange **New Season** badge on their posters in the TV library and the Dashboard's Recently Added row, and that season's tab is marked **New** on the show page.
* **Help when TMDB is blocked**: WatchMark now tells the difference between being offline and TMDB being blocked on your network (which some internet providers, such as Jio, do). When TMDB is blocked, a message suggests turning on Cloudflare WARP or using 1.1.1.1 as your DNS, with a **Retry** button and a link to WARP.

### Changed
* **Offline detection** now checks TMDB itself, not just general internet access, and rechecks every 15 seconds while there's a problem, so it notices quickly when the connection comes back.
* While TMDB can't be reached, actions that need it fail straight away with a clear explanation instead of waiting through long timeouts.

### Fixed
* The background show update kept retrying every show when TMDB was unreachable, then waited 12 hours before trying again. It now pauses while TMDB is unreachable and runs as soon as it's reachable again.
* Images that failed to download are retried as soon as TMDB is reachable again, and ones that fail twice are no longer dropped from the retry queue.
* Some error messages showed raw technical text such as `{"code":"OFFLINE",...}` instead of a readable message.
* **"VLC Authentication Error" when pressing Play while another episode was playing**: WatchMark read VLC's start-up messages and treated any line containing the word "error" as a failure. VLC prints harmless ones (for example about audio), so WatchMark closed the new VLC and showed this error. Launch success is now judged by whether VLC actually starts and responds.
* **Slow Play button**: pressing Play no longer waits up to 2 seconds before responding; VLC opens in the background.
* Switching episodes no longer reports the closed episode as "Playback interrupted", and a session can no longer lose progress tracking because the previous one was closed.
* If VLC is playing but WatchMark can't read its progress, or VLC closes before playback starts, you now get a message explaining it instead of nothing happening.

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
* **Dashboard spotlight**: suggests what to watch next, starting with shows you're partway through, newly aired episodes and season finales, with a **Resume** button.
* **Binge sessions in History**: episodes of the same show watched within 6 hours are grouped together, and you can expand a session to see each one. A moon icon marks sessions that ran past midnight.
* **Quick search** in the top bar filters the Dashboard and Library as you type.
* **Upcoming Airings**: a Dashboard row with the next scheduled episodes of your shows, with "Airing Today" highlights.
* **New season alerts**: a Dashboard banner, which you can dismiss, when a show you track gets a new season.
* **Background updates**: shortly after launch, WatchMark checks TMDB for new seasons, newly scheduled episodes and changed air dates on your shows.
* **Reduced motion**: large animations are skipped when Windows is set to reduce motion.

### Changed
* Large libraries scroll smoothly, because only the posters on screen are drawn.
* Season tabs are a single row you can scroll sideways.
* Rating badges look the same everywhere.

### Fixed
* **High GPU use while idle**: the Dashboard could keep the GPU at about 70%. It now stays at 0–1%.
* Deleting a show also removes all of its episodes.
* Files with very long Windows paths open in VLC.
* Very long descriptions no longer cause problems.

---

## [1.1.0] - 2026-08-15

### Added
* **Folder scanner**: finds video files in a folder and its subfolders, and matches them to episodes from names like `S01E01` or `Season 1 Episode 1`. Long Windows paths and `.lnk` shortcuts work too.
* **Inbox**: files that couldn't be matched are grouped by title, so you can match a whole group at once or link files by hand.
* **Backup and restore**: back up the database from Settings, with SHA-256 checks, automatic removal of old backups and safe restore.
* **Database optimization** in Settings.
* **Safer API key storage**: your TMDB key is kept in Windows Credential Manager.
* **System tray and shortcuts**: scan a folder or check for updates from the tray, or press `Ctrl+Shift+S` to scan.

### Changed
* Scanning a large folder uses less memory and shows results as they're found.

### Fixed
* The app could fail to start while opening its database.
* A damaged settings file is reset to the defaults instead of crashing the app.

---

## [1.0.0] - 2026-08-01

### Added
* **New desktop app**: WatchMark was rebuilt with Tauri, Rust and React, replacing the earlier Python version.
* **VLC tracking**: starts VLC for you and follows playback in the background, using a free local port and a new password each time.
* **Resume**: continues an episode from the second where you stopped.
* **Automatic completion**: episodes count as watched after 90%, or within the last 2 minutes.
* **Local database**: your library and history are stored on your PC, and updates keep your data.
* **TMDB details**: search for shows and movies, with posters and backdrops saved for offline use.
* **Dark design** with orange accents.

---

<div align="center">
  <sub>WatchMark Media Tracker • Built with Tauri, Rust, and React</sub>
</div>
