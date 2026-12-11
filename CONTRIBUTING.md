# Contributing to RequestMan

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Look at the README for setup (`npm install`, `npm run tauri dev`).

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep the change focused. Add or update tests in `src/lib/*.test.ts` (or the Rust tests) when you change logic.
3. Run the checks locally:
   ```
   npx tsc --noEmit -p .
   npm test
   cargo test --manifest-path src-tauri/Cargo.toml
   ```
4. Open a pull request against `main` and describe what changed and why. Screenshots help for UI changes.

`main` is protected: changes land through pull requests, the CI check must pass, and the history stays linear (squash or rebase merges).

## Guidelines

- Data stays local. No telemetry or network calls other than the requests the user sends.
- Variables, secrets and exports: never export secret values by default.
- Keep the UI keyboard accessible and readable in both themes.

## Reporting security problems

Please do not open a public issue for security problems. Use GitHub's "Report a vulnerability" under the Security tab.
