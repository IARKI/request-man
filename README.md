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
- **Scripts:** a pre-request and a post-response JavaScript script per request, to read the request or response and set variables (see [Scripts](#scripts)).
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

Windows builds are signed through the SignPath Foundation (see [Code signing policy](#code-signing-policy)). macOS builds are not signed yet, so Gatekeeper warns on first launch: right-click the app and choose Open.

### Uninstall

| Platform | How |
| --- | --- |
| Debian / Ubuntu | `sudo apt remove requestman` |
| Fedora / RHEL | `sudo dnf remove RequestMan` |
| AppImage | delete the file |
| Windows | Settings → Apps → RequestMan → Uninstall |
| macOS | drag RequestMan from Applications to the Trash |

Uninstalling does not delete your data (see below). Remove the data folder yourself if you want it gone. RequestMan changes no system settings other than installing the app and its menu entry.

## Scripts

Every request has a **Scripts** tab with two boxes:

- **Pre-request script** runs before the request is built. Use it to change the request, or to set variables that the URL, headers or body then use.
- **Post-response script** runs after the response arrives. Use it to read the response and store values such as a token.

Scripts are plain JavaScript (modern syntax works), with syntax colouring and autocompletion: type `rm.` to see what is available, use ↑/↓ and Enter or Tab to accept, Esc to dismiss. The **Reference** tab next to the two script tabs lists everything below with examples. They run in a sandbox (QuickJS compiled to WebAssembly) with **no access to your files, the network, the page or the app**, so a script in an imported collection cannot do anything beyond reading and changing its own request. A script that runs longer than 2 seconds is stopped.

A failing pre-request script stops the request and shows the error. A failing post-response script keeps the response and shows the error in the response's **Console** tab. Anything you `rm.log(...)` or `console.log(...)` also appears there.

### The `rm` object

| | |
| --- | --- |
| `rm.request.method`, `.url`, `.body` | Read or change them. Changes apply to this send only and are never saved into the request. `body` is the raw text for JSON, text and XML bodies. In a post-response script they describe what was actually sent, with variables filled in. |
| `rm.request.headers` | `.get(name)`, `.set(name, value)`, `.remove(name)`, `.has(name)`, `.all()`. Names are case-insensitive. |
| `rm.request.json()` | The body parsed as JSON. |
| `rm.response` | Post-response only: `.status`, `.statusText`, `.ok`, `.timeMs`, `.size`, `.body`, `.text()`, `.json()`, `.headers.get(name)`, `.headers.has(name)`, `.headers.all()`. |
| `rm.variables` | `.get(key)`, `.set(key, value)`, `.unset(key)`, `.has(key)`. Variables you set last until you close the app and take priority over environments. `get` also reads environment and collection variables. |
| `rm.env` | `.get(key)`, `.set(key, value)`, `.unset(key)`, `.name`. Writes to the selected environment with the highest priority, and the change is saved. It throws a clear error if no environment is selected. |
| `rm.resolve(text)` | Fills in `{{variables}}` in a string. |
| `rm.uuid()` | A new random UUID. |
| `rm.log(...)` | Writes to the Console tab. |

Values you set are converted to text. Changes made before an error in a script are kept.

### Examples

Add a request id and use it in the URL:

```js
// pre-request
rm.variables.set("requestId", rm.uuid());
rm.request.headers.set("X-Request-Id", rm.variables.get("requestId"));
```

Log in once and reuse the token everywhere (the other requests use `{{token}}`):

```js
// post-response of the login request
if (rm.response.ok) {
  rm.env.set("token", rm.response.json().accessToken);
} else {
  rm.log("login failed", rm.response.status);
}
```

Sign the body:

```js
// pre-request
rm.request.body = JSON.stringify({ ...rm.request.json(), sentAt: new Date().toISOString() });
```

### Notes

- Scripts are saved with the request and included in the **RequestMan** export and import format (as `prerequest` and `postresponse` events). Postman scripts use a different API (`pm.*`), so they are not imported or exported.
- Scripts run in the desktop app and in the browser build.
- There is no `rm.test` or assertions yet. Use `rm.log` to inspect values.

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

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. RequestMan has no telemetry, accounts or update checks. The only network traffic is the requests you send yourself.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org)

- **Scope:** only the Windows installers built from this repository by the GitHub Actions workflow in `.github/workflows/release.yml`. Nothing built elsewhere is signed, and no third-party binaries are signed under this project.
- **Roles:**
  - Authors and reviewers: the [committers](https://github.com/IARKI/request-man/graphs/contributors). Every change from a non-committer goes through a pull request that a committer reviews before it is merged (enforced by the `main` ruleset).
  - Approvers: [IARKI](https://github.com/IARKI), who approves every signing request manually.
- **Security:** all team members use multi-factor authentication on GitHub and SignPath.
- **Privacy:** see [Privacy](#privacy).

## License

See [LICENSE](LICENSE).

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## Project layout

```
src/            React UI (components, zustand stores, lib/ for pure logic and tests)
src-tauri/      Rust backend: HTTP sender (http.rs) and file storage (store.rs)
public/images/  Logos
```
