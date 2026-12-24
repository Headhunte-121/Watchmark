# Working rules for coding agents

These rules apply to any AI coding agent working on WatchMark. Follow them for every change without being asked.

## Before you start
- Read the whole issue or request, including the edge cases it mentions.
- Follow the patterns already in the code. For example, data-loading commands take a `requestId` so they can be cancelled, and the frontend calls them through the `useAsyncInvoke` hook.

## Where code goes
- **Backend:** Rust code, `Cargo.toml` and the database schema are in `watchmark-tauri/src-tauri`. Run `cargo` commands from that folder.
- **Frontend:** React, TypeScript and Tailwind code is in `watchmark-tauri/src`.

## Checks
- Every code change must compile: run `cargo check` for Rust and `npm run build` for the frontend.
- Changes to documentation or repository settings don't need either.
- Add or change automated tests only when the task asks for it.

## Before you commit
- Compare the result with the request, point by point, and fix anything that's missing.
- Read the diff for behaviour that was removed or broken by accident. A refactor keeps everything the old code did.
- Delete temporary files.

## Commits and repository
- Use conventional commit messages (`feat:`, `fix:`, `docs:`, `chore:`) and reference the issue, for example `Closes #14`.
- Keep scratch notes, debug output and abandoned experiments out of commits and commit messages. List local-only files in `.git/info/exclude`.
- Never commit built binaries. Releases are Git tags with files attached to the GitHub Release.
- Track work in GitHub issues and milestones, not in progress files.
- `CHANGELOG.md` is for users. Leave out tooling, CI and internal refactors.
