<p align="center">
  <img src="public/images/logo_full.png" alt="RequestMan" width="260">
</p>

# RequestMan

A lightweight, local-first API client for the desktop, in the spirit of Postman. Built with Tauri 2, React and Rust. Your data stays on your machine as plain JSON files.

## Features

- **Requests:** all common methods, headers, query params (edited in the URL or the table), and bodies: raw (JSON, text, XML), form-urlencoded, multipart form-data with files, and binary.
- **Auth:** bearer, basic, API key (header or query) and OAuth 2.0.
- **Environments you design yourself:** group environments into collections, each "pick one" or "pick many", and combine them freely. You are never forced to pick one. Later collections override earlier ones. Save combinations as combos.
- **Variables:** `{{name}}` in URLs, headers, bodies and auth. Resolved variables are blue, unresolved ones red, with the current value on hover and `{{` autocompletion. Collection variables, secret variables, and dynamic `{{$guid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt}}`.
- **Per-request environments:** optionally remember which environments each request uses (Settings).
- **Collections and history:** nested folders, drag and drop, search, tabs, history of sent requests.
- **Code generation:** cURL, Java (Unirest, OkHttp, java.net.http), JavaScript (fetch, Axios), Python, Go, PHP, C# and Ruby.
- **Import and export:** cURL, Postman collections, Postman environments, and RequestMan's own JSON formats for collections and environments. Combinations of environments export to Postman as one merged environment. Secret values are left out unless you ask for them.
- **Settings:** timeout, redirects, SSL verification, proxy, light and dark theme.

## Install

Download an installer from the [Releases](https://github.com/IARKI/request-man/releases) page.

| Platform | File |
| --- | --- |
| Debian / Ubuntu | `.deb` (`sudo apt install ./RequestMan_*.deb`) |
| Fedora / RHEL | `.rpm` |
| Any Linux | `.AppImage` (`chmod +x`, then run) |
| Windows | `.msi` or `-setup.exe` |
| macOS | `.dmg` (Intel and Apple Silicon) |

The installers are not code-signed, so Windows SmartScreen and macOS Gatekeeper warn on first launch. On macOS, right-click the app and choose Open.

## Where data is stored

Collections, environments, history and settings are JSON files in the app's data directory (on Linux, `~/.local/share/com.requestman.app`). Back them up or sync them like any other file. Secret values and credentials you type into requests are stored there as plain text.

## Develop

Requirements: Node 22+, Rust (stable), and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS (on Linux: `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `libssl-dev`).

```
npm install
npm run tauri dev      # desktop app with hot reload
npm run dev            # UI only in the browser (no files, proxy or SSL options; CORS applies)
npm test               # unit tests
cargo test --manifest-path src-tauri/Cargo.toml   # request sender tests
npm run tauri build    # installers for your OS
```

Restart `npm run tauri dev` after changing Rust code or `tauri.conf.json`.

## Releasing

Push a tag such as `v0.1.1` (after bumping the version in `tauri.conf.json`, `package.json` and `Cargo.toml`). The GitHub Actions workflow builds installers for Linux, Windows and macOS and attaches them to a draft release.

## Project layout

```
src/            React UI (components, zustand stores, lib/ for pure logic and tests)
src-tauri/      Rust backend: HTTP sender (http.rs) and file storage (store.rs)
public/images/  Logos
```
