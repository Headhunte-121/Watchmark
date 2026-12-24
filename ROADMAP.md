# Roadmap

What's been released and what's planned next. Plans can change, and there are no fixed dates. The [changelog](CHANGELOG.md) has the full list of changes.

| Version | Focus | Status |
| :--- | :--- | :--- |
| v1.0 | Core app, SQLite storage, VLC tracking | Released |
| v1.1 | Folder scanner, Inbox, backups | Released |
| v1.2 | Dashboard spotlight, history timeline, performance | Released |
| v1.2.1 | Rebuilt watch history, crash recovery | Released |
| v1.2.2 | VLC switching, restricted networks, New Season badges | Released |
| v1.2.3 | History calendar and search, new episode tags | Released |
| v1.2.4 | Actual watching time, working settings | Released (current) |
| v1.3 | Library filters, cast and crew details | Planned |
| v1.4 | Track selection, more background features | Planned |
| v1.5 | Statistics, import and export | Planned |
| v2.0 | Visual refresh, command palette | Idea stage |

---

## Released

### v1.0: core app
- Desktop app with a Rust backend and a React and TypeScript frontend, built on Tauri 2.
- SQLite database in write-ahead logging mode.
- Follows playback through VLC's local HTTP interface and resumes where you stopped.
- Marks episodes complete once you've watched 90%.
- TMDB search and details, with images cached on your PC.

### v1.1: files and storage
- Folder scanner that recognises common episode naming patterns, long Windows paths and `.lnk` shortcuts.
- Inbox for files that couldn't be matched automatically.
- Backups with SHA-256 checksums, and database optimization.
- TMDB API key stored in Windows Credential Manager.

### v1.2: dashboard and timeline
- Dashboard spotlight that ranks what you're most likely to watch next.
- Consecutive episodes of a show grouped into one session in History.
- Large libraries only draw the posters that are on screen.
- Idle GPU use down from about 70% to 0–1%.
- Quick search across the library and dashboard.

### v1.2.1: watch history
- Rebuilt history timeline with daily totals, filters and loading as you scroll.
- Remove a play or a whole session, with Undo.
- Pages that fail to draw show a recovery panel instead of a blank window.
- Completed plays are recorded in History again.

### v1.2.2: playback and connectivity
- Pressing Play while another episode is playing switches cleanly.
- Detects when TMDB is blocked on your network and suggests a fix.
- New Season badges, and a Recently Matched sort.
- Every title loads, not only the first 50.
- File access limited to the app's data and the folders you scan.

### v1.2.3: calendar and reliability
- History calendar with posters, and search across everything you've watched.
- New episode tags on posters.
- Titles removed from the Inbox stay removed until you restore them.
- A folder can be scanned every time WatchMark starts.
- More reliable tracking and file matching.

### v1.2.4: actual watching time
- Measures the time you really spent watching, shown next to the runtime.
- Auto-complete Threshold, Binge Grouping, Auto-Resume and Language settings take effect.
- Missing seasons, failed restores and pages that can't load are reported, with a way to try again.

---

## Planned

### v1.3: library and details
- Filter the library by genre, release year and watch status.
- Sort by runtime.
- Preview cards when you hover over a poster.
- Cast, director and content rating on each title.
- Link files to a whole season at once.
- Favourites, tags and personal notes.
- Compact grid and list views.

### v1.4: playback and background features
- Choose the audio and subtitle track before playback starts.
- Shortcuts for skipping intros and outros, and for playback speed.
- Show what's playing inside WatchMark, and minimize it while VLC plays.
- Several watch folders, with rules for what to ignore.
- Notice new files while the app is running.
- More actions in the system tray.

### v1.5: statistics and data
- Statistics on time watched, genres and habits.
- "On this day" memories from your history.
- Add or change the date of a past play.
- Import history from Trakt and Letterboxd.
- Export everything as JSON.
- Hide a title from Continue Watching without deleting its history.

### v2.0: ideas
- Background colours taken from the artwork.
- Command palette (`Ctrl+K`).
- Back and forward with the mouse side buttons.
- Smoother transitions and small animations.
