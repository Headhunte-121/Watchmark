# Contributing to WatchMark

Thanks for your interest in WatchMark. It's a student project with one maintainer, so replies can take a few days. Bug reports, ideas and pull requests are all welcome. Please be respectful and constructive.

## Development setup

You need:

1. [Node.js](https://nodejs.org/) 20 or later
2. [Rust](https://www.rust-lang.org/tools/install), latest stable
3. The Microsoft C++ Build Tools, which Tauri needs on Windows
4. [VLC Media Player](https://www.videolan.org/vlc/)
5. A free [TMDB API key](https://www.themoviedb.org/settings/api) for show and movie details

```bash
git clone https://github.com/Headhunte-121/Watchmark.git
cd Watchmark/watchmark-tauri
npm install
npm run tauri dev
```

See [Local development](docs/dev/LOCAL_DEVELOPMENT.md) for logs, data locations and troubleshooting.

## Code guidelines

Some older code doesn't follow all of these yet. Please follow them in new code.

### Rust backend (`watchmark-tauri/src-tauri`)
- Run slow work (folder scans, TMDB requests, database writes) asynchronously, or in `tokio::task::spawn_blocking`.
- Long-running loops wait on timers or events with `tokio::select!`. Don't busy-wait.
- Return `AppError` (in `src/error.rs`) and use `?`. Avoid `.unwrap()` where a failure is possible.
- SQLite runs in WAL mode. Change PRAGMAs with `conn.pragma_update(...)`.

### React frontend (`watchmark-tauri/src`)
- Give data from the backend a TypeScript interface, and avoid `any`.
- Load data through the `useAsyncInvoke` hook, which handles timeouts and cancellation.
- Use `VirtualPoster` for large poster grids, and respect the reduced-motion setting in animations.
- Colours: background `#0D0F14`, surfaces `#1F222A`, accent `#FF6B00`.

## Using AI coding tools

Most of WatchMark was written with AI coding agents, so using them is fine. Point your agent at [`AGENTS.md`](AGENTS.md), and read and test the result yourself before you open a pull request.

## Pull requests

1. Fork the repository and create a branch from `develop`.
2. Make your change, with commit messages like `feat: ...`, `fix: ...` or `docs: ...`.
3. Check that everything passes:

   ```bash
   cd watchmark-tauri
   npm run build        # type check and frontend build
   cd src-tauri
   cargo check
   cargo test
   ```

4. If users will notice the change, add a line to `CHANGELOG.md` under `[Unreleased]`.
5. Open the pull request against `develop` and describe what changed and how you tested it.

`develop` is the default branch and gets everyday work and minor releases. `main` only moves for major releases.
