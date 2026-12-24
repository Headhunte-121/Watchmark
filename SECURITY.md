# Security policy

WatchMark is a student project with one maintainer. Fixes go into the latest release, so please update before reporting a problem.

| Version | Supported |
| :--- | :--- |
| Latest 1.2.x | Yes |
| Older | No |

## How your data is handled

- **Local database.** Your history, ratings and file links are stored on your PC in `%LOCALAPPDATA%\WatchMark\WatchMark\data\db\watchmark.db`. There is no telemetry. TMDB receives search terms and title IDs. The app also checks its connection with Google's and Cloudflare's test pages, and loads a placeholder photo from Unsplash when a title has no artwork.
- **TMDB API key.** It's stored in Windows Credential Manager. If that isn't available, it falls back to an obfuscated value in `settings.json`, which is not encryption.
- **VLC connection.** WatchMark talks to VLC over `127.0.0.1` only, on a free local port with a new random password for every session.
- **File access.** The app's image and file protocols resolve each path and serve only WatchMark's own data folder and the folders you scan.

## Reporting a vulnerability

Please don't post the details publicly. Open an issue that only says you've found a security problem, without describing it, and I'll arrange a private way to share it.

When we're in touch, please include the steps to reproduce the problem and what someone could do with it. I'll reply as soon as I can.
