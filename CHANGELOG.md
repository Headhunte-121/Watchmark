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
