# WatchMark

<div align="center">

[![Release](https://img.shields.io/github/v/release/Headhunte-121/Watchmark?label=release)](https://github.com/Headhunte-121/Watchmark/releases/latest)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8D5?logo=tauri&logoColor=white)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-2021-CE412B?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**A local-first desktop watch tracker for people who play their own video files in VLC: it remembers where you stopped, marks episodes watched and keeps a diary of everything you've seen, with no server and no account.**

<img src="docs/images/library.webp" alt="Movie library: a grid of posters with release years, personal ratings and watch progress" width="900">

<img src="docs/images/history.webp" alt="Watch history: a day-by-day timeline of episodes next to a calendar filled with the posters of what was watched each day" width="900">

<sub>Shown with a sample library of public-domain films and Blender open movies (© Blender Foundation, CC BY). <a href="docs/images/CREDITS.md">Image credits</a></sub>

Student project · Windows · Rust + Tauri + React · 550+ commits since March 2026

[Features](#features) • [Getting started](#getting-started) • [Architecture](#architecture) • [Measured results](#measured-results) • [How it was built](#how-it-was-built) • [Limitations](#known-limitations) • [Documentation](docs/README.md)

</div>

| | |
| :--- | :--- |
| **Download (Windows)** | [Latest release](https://github.com/Headhunte-121/Watchmark/releases/latest): installer (4.8 MB), MSI, or standalone `WatchMark.exe` (16.3 MB) |
| **What's changed** | [CHANGELOG.md](CHANGELOG.md) |
| **How it's built** | [docs/README.md](docs/README.md): features, system design, database schema, development process, testing |

---

## About the project

WatchMark is a student project: a Windows desktop app that keeps a diary of what you watch in **VLC Media Player**. It launches VLC for you, follows playback through VLC's local HTTP interface, remembers where you stopped, and marks episodes as watched when you finish them. Show and movie details come from [The Movie Database (TMDB)](https://www.themoviedb.org/), and everything is stored in a local SQLite database on your machine.

I built it because I watch a lot of locally stored shows and lectures and kept losing track of where I was. Media servers such as Plex or Jellyfin solve that, but they run as always-on services and are far more than I needed. WatchMark only runs while it's open and needs no server or account.

The project was also a way to learn desktop application engineering end to end: a Rust backend, a React frontend, inter-process communication, a relational schema that evolves over time, and supervising an external process. It has been in development since March 2026 with AI coding assistants under my direction; [How it was built](#how-it-was-built) explains how that worked and where it went wrong.

| | |
| :--- | :--- |
| **Status** | Active student project. Latest release: [v1.2.4](https://github.com/Headhunte-121/Watchmark/releases/latest) |
| **Platform** | Windows 10 / 11 (the only platform tested) |
| **Scope** | 53 backend commands, 21 schema versions |
| **License** | MIT |

---

## Features

### Playback tracking with VLC
- Launches VLC on the episode's file and resumes from the last saved position.
- Follows playback through VLC's HTTP interface, bound to `127.0.0.1` on the first free port between 8080 and 8090 with a random per-session password.
- Marks an episode **Completed** once you've watched 90% of it, or a percentage you choose (for clips under five minutes, everything except the last 30 seconds). Otherwise it saves your position so you can resume.
- Measures the time you **actually** spent watching, next to the runtime of what you played. Breaks of up to 10 minutes count; leaving VLC paused in the background doesn't.
- Ignores accidental launches: a play shorter than 5% of the episode is discarded rather than recorded.
- Press Play on another episode while one is playing: the old one closes cleanly and the new one is tracked within about a quarter of a second.

### Library and metadata
- Search TMDB for shows and movies and add them to your library.
- Fetches seasons, episodes, air dates, synopses, ratings, posters, backdrops and episode stills, and caches the images locally so the library still looks right offline.
- A background check after launch picks up new seasons, newly scheduled episodes and changed air dates for shows you track.
- Dashboard with a resume-focused spotlight, Continue Watching, Recently Added, Upcoming Airings and New Season alerts.
- Personal 0–10 ratings, separate from the TMDB score.
- A **New Season** badge on posters for 30 days after a show's next season premieres, and tags for new episodes in your library and episodes that have recently aired.

### Local files and the Inbox
- Scans folders recursively and matches files to episodes from common naming patterns (`S01E02`, `S01E01-E02`, `Season 1 Episode 2`, three-digit episode numbers).
- Handles Windows long paths, `.lnk` shortcuts and symlink loops, and skips hidden and unfinished files.
- Files it can't match go to an **Inbox**, grouped by guessed title, where you match a whole group in one click or map files to episodes by hand. Files you remove from it stay removed, and you can bring them back.
- Can scan your chosen folder automatically each time the app starts.

### Watch history
- A timeline grouped by day, with consecutive episodes of the same show collapsed into binge sessions.
- A calendar with the poster of what you watched each day, monthly totals and your most watched titles. Click a day to jump to it.
- Each play shows when you watched it, how far you got, how long you really spent on it, and how long after airing you watched it.
- Search your history, filter by TV or movies, remove individual plays or whole sessions (with undo), or clear the history.

### Restricted networks
- Tells "offline" apart from "TMDB is blocked on this network", which some internet providers (for example Jio) do, by checking neutral test sites and TMDB separately.
- When TMDB is blocked, explains it and suggests Cloudflare WARP or 1.1.1.1 DNS. TMDB actions fail immediately with that explanation instead of hanging on timeouts.
- Pauses background updates while TMDB is unreachable and catches up automatically as soon as it's back.

### Your data
- Everything lives in one SQLite database under `%LOCALAPPDATA%\WatchMark`, using write-ahead logging.
- Automatic daily backups with SHA-256 checksum files and a configurable number of kept copies, plus manual export, restore and database optimization from Settings.
- The TMDB API key is stored in Windows Credential Manager, not in a plain-text settings file.

---

## Getting started

### Install a release
1. Download `WatchMark_<version>_x64-setup.exe` from the [latest release](https://github.com/Headhunte-121/Watchmark/releases/latest) and run it. It installs for the current user, so no administrator prompt.
2. Install [VLC Media Player](https://www.videolan.org/vlc/) if you don't have it, then set its location in **Settings → General**. **Restore Default** finds a standard VLC install automatically.
3. Get a free TMDB API key ([TMDB account settings → API](https://www.themoviedb.org/settings/api)) and enter it in **Settings → General**.
4. Search for a show, add it, then scan the folder that holds its files.

Each release also includes an MSI installer, a standalone `WatchMark.exe`, and a `SHA256SUMS.txt` you can use to verify the downloads.

> [!IMPORTANT]
> - The installer isn't code-signed, so **Windows SmartScreen may warn** the first time. Choose *More info → Run anyway* only for a file downloaded from this repository's releases, and check it against `SHA256SUMS.txt` (`Get-FileHash <file> -Algorithm SHA256` in PowerShell).
> - This is a student project. Your data stays on your PC and backups run daily, but keep your own copy of anything you can't afford to lose.
> - WatchMark catalogues video files you already have. It doesn't download, stream or share any media.

### Build from source
Requirements: Node.js 20 or later, the Rust toolchain (stable), and the Microsoft C++ Build Tools that Tauri needs on Windows.

```bash
git clone https://github.com/Headhunte-121/Watchmark.git
cd Watchmark/watchmark-tauri
npm install
npm run tauri dev
```

`npm run tauri build` produces the release executable and installers in `watchmark-tauri/src-tauri/target/release/`. See [Local development](docs/dev/LOCAL_DEVELOPMENT.md) for logs, data locations and troubleshooting.

---

## Architecture

```mermaid
graph LR
    subgraph UI["Frontend · React 19 + TypeScript"]
        Views[Views: Dashboard, Library, Show page,<br/>Search, Inbox, History, Settings]
        Stores[Zustand stores]
    end

    subgraph Core["Backend · Rust + Tokio (Tauri v2)"]
        Cmd[Tauri commands and events]
        DB[(SQLite · rusqlite)]
        Queue[Write queue]
        VLC[VLC supervisor]
        Scan[File scanner]
        TMDB[TMDB client]
    end

    Views <-->|invoke / events| Cmd
    Stores --- Views
    Cmd --> DB
    Cmd --> Queue --> DB
    Cmd --> VLC <-->|HTTP on 127.0.0.1| VLCApp[VLC Media Player]
    Cmd --> Scan --> Disk[Your video files]
    Cmd --> TMDB <-->|HTTPS| TMDBAPI[TMDB API]
```

### What happens when you press Play
1. **Launch.** The backend picks a free local port, starts VLC with its web interface bound to `127.0.0.1` and a fresh random password, and returns to the UI in about 20 ms.
2. **Track.** A Tokio task waits on two things at once, VLC exiting or the next one-second poll, and does nothing in between. It saves your position on pause, after a big jump, or every minute of playback.
3. **Decide.** When VLC closes, the play is recorded as completed (90% or more, unless you changed it), in progress, or discarded as an accidental launch (under 5%), and the history and dashboard refresh.
4. **Store.** Reads use their own read-only connections, so the UI never waits on a write; writes go through a single queue that retries when the database is busy.

| Layer | Technology | Why |
| :--- | :--- | :--- |
| Desktop shell | Tauri v2 | Small installer and native windowing using the system WebView2 instead of bundling Chromium. |
| Backend | Rust 2021, Tokio | Type and memory safety for file, process and database work; async I/O for polling VLC and calling TMDB. |
| Frontend | React 19, TypeScript, Vite | Typed components; fast rebuilds during development. |
| Styling | Tailwind CSS, Framer Motion | Consistent dark design tokens and view transitions, with reduced-motion support. |
| State | Zustand | Small global stores for settings, background tasks and cached views. |
| Storage | SQLite via rusqlite (WAL mode) | A single local file that handles concurrent reads well and needs no server. |

More detail: [System design](docs/architecture/SYSTEM_DESIGN.md) and [Database schema](docs/architecture/DATABASE_SCHEMA.md).

### Repository layout

```text
watchmark-tauri/
├── src/                 React frontend (components, stores, hooks, utilities)
└── src-tauri/
    ├── src/             Rust backend (commands, db, vlc, scanner, tmdb, network, backup, ...)
    ├── capabilities/    Tauri permission configuration
    └── tauri.conf.json  App and installer configuration
docs/                    Features, architecture, development process, testing and screenshots
AGENTS.md                Working rules given to the AI coding agents
```

---

## Measured results

Measured on one Windows 11 laptop while fixing the related bugs. Read them as indicative, not as benchmarks.

| What | Result |
| :--- | :--- |
| Play button responds | **~20 ms** (was up to 2 s); VLC is being tracked 230–740 ms later |
| Switching episodes while one is playing | **250–430 ms**, mostly closing the previous VLC (this used to fail with an error) |
| Idle GPU use with animations on | **~70% → 0–1%** after removing a blur-heavy background animation |
| Watch history paging | All 985 plays in a real database load across 21 pages, with no binge session split between pages |
| Noticing TMDB is blocked | ~2 s after launch; recovers within one 15-second check once it's reachable |
| Download size | 4.8 MB installer, 16.3 MB standalone executable |

---

## How it was built

WatchMark was written with AI coding agents doing most of the typing, while I set the direction, broke the work down and reviewed the results. Roughly:

1. **Plan in small pieces.** I split the app into areas (storage, VLC tracking, scanning, metadata, UI) and then into small, individually testable tasks, each tracked as an issue.
2. **One task at a time.** Each task was handed to an agent with explicit rules ([`AGENTS.md`](AGENTS.md)): where code lives, which project patterns to follow, and that the code must compile before a task counts as done.
3. **Review and test by hand.** I read the diffs, ran the app on my own machine, and checked behaviour with Task Manager, the WebView DevTools and the SQLite database itself.

What worked well: the Rust compiler and TypeScript's type checker catch a lot of agent mistakes immediately, and small tasks kept changes reviewable. What didn't: "it compiles" is not "it works". Several real bugs survived because nothing exercised them end to end. The [development process](docs/dev/DEVELOPMENT_PROCESS.md) page covers the workflow and these lessons in more detail.

### Bugs worth reading about
- **Watch progress was never saved.** A SQL `UPDATE` matched an integer timestamp column against a date string, so it never found its row: all 616 tracked plays showed 0%. Found by reading the database directly, not the UI.
- **"VLC Authentication Error" when switching episodes.** The app scanned VLC's log for the word "error" and treated it as a failure, but VLC prints harmless ones about audio. Launch success is now judged by VLC's interface actually answering.
- **A blank window on startup.** A React hook ran after an early `return`, so the hook count changed when data arrived, and with no error boundary the whole UI unmounted. Every view now has an error boundary that logs to disk.
- **Tests that would have deleted the user's data.** One test cleared the app's data folder, and in test builds that pointed at the real one. Test builds now use a temporary folder and a separate credential entry.

---

## Testing

- **Rust unit tests** (87) cover the database layer, migrations, backups and restore, filename parsing, input sanitization, the task queue and parts of the TMDB client. They run against a temporary data folder, never your real library.
- **Type checking** with `cargo check` and `tsc` runs on every change, and in CI on GitHub Actions.
- **Manual testing** on Windows 11 covers the parts that are hard to unit test: VLC playback, the UI and real media folders. Recent fixes were also checked in the running app through the WebView DevTools protocol.

There are no automated frontend or end-to-end tests yet. See [Testing](docs/testing/TESTING.md) for what is and isn't covered.

---

## Privacy and security

- **Your library and history never leave your PC.** TMDB receives search terms and title IDs. The app also checks its connection with Google's and Cloudflare's test pages, and loads a placeholder photo from Unsplash when a title has no artwork.
- **VLC's interface listens on `127.0.0.1` only**, on a free port with a new 16-character password for every session.
- **The TMDB API key is stored in Windows Credential Manager**, external requests are HTTPS-only, and values from users or TMDB are passed to SQL as bound parameters.
- **File access is limited** (since v1.2.2): the app's image and file protocols serve only its own data folder and the folders you scan.
- **The window can't touch your files itself:** it has no file-system or program-launching permissions, so all file access goes through the Rust backend.

---

## Known limitations

- **Windows only.** Some code is written to compile elsewhere, but only Windows 10/11 has been built and tested.
- **VLC only.** Tracking depends on VLC's HTTP interface; other players aren't supported.
- **Needs TMDB.** Adding shows and refreshing metadata require a TMDB API key and a network that can reach TMDB. Some internet providers (for example Jio) block TMDB. WatchMark detects this and suggests Cloudflare WARP or 1.1.1.1 DNS, which usually fixes it. Already-added shows, history, playback and cached artwork keep working either way.
- **File names.** Names like `Show 1x02`, `Show - 07` and `Movie (1963)` aren't recognised yet. They go to the Inbox, where you match them by hand.
- **Older watch history.** Plays recorded before v1.2.1 have no saved progress because of a bug fixed in that release.

---

## Roadmap

| Version | Focus | Status |
| :--- | :--- | :--- |
| v1.0 | Core architecture, SQLite storage, VLC tracking | Released |
| v1.1 | Folder scanner, Inbox, credential storage | Released |
| v1.2 | Dashboard spotlight, history timeline, performance fixes | Released |
| v1.2.2 | VLC switching fix, restricted-network handling, New Season badges, full library list, "Recently Matched" sort, test fixes | Released |
| v1.2.3 | History calendar and search, new episode tags, remembered Inbox removals, startup scan, tracking and matching fixes | Released |
| v1.2.4 | Actual watching time, working playback and language settings, fixes from a full code review | Released (current) |
| v1.3 | Library filtering and sorting, cast and crew details | Planned |
| v1.4 | VLC audio/subtitle track selection, tray mode | Planned |
| v1.5 | Viewing statistics, import/export | Planned |
| v2.0 | Visual refresh, command palette (`Ctrl+K`) | Idea stage |

Details are in [ROADMAP.md](ROADMAP.md) and the [changelog](CHANGELOG.md).

---

## Legal

WatchMark is a personal cataloguing tool for media files you own. It does not host, stream, download or share any media. Metadata and images come from the official TMDB API.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## License and acknowledgements

Released under the [MIT License](LICENSE).

Thanks to [VideoLAN](https://www.videolan.org/) for VLC, [TMDB](https://www.themoviedb.org/) for their API, and the [Tauri](https://tauri.app/) project. Built with Tokio, rusqlite, reqwest, React, Vite, Tailwind CSS, Framer Motion, Zustand and Lucide icons.

**AI tools:** most of the code was written by AI coding agents (Google's Jules and Antigravity, later Claude Code by Anthropic) working issue by issue under my direction. I planned the features, set the rules in [`AGENTS.md`](AGENTS.md), reviewed the changes and tested the app.
