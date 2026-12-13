<p align="center">
  <img src="public/images/logo_full.png" alt="RequestMan" width="260">
</p>

# RequestMan

A lightweight, local-first API client for the desktop, in the spirit of Postman. Built with Tauri 2, React and Rust. Your data stays on your machine in a local SQLite database.

## Features

- **Requests:** all common methods, headers, query params (edited in the URL or the table), and bodies: raw (JSON, text, XML), form-urlencoded, multipart form-data with files, and binary.
- **Auth:** bearer, basic, API key (header or query) and OAuth 2.0.
- **Environments you design yourself:** group environments into collections, each "pick one" or "pick many", and combine them freely. You are never forced to pick one. Later collections override earlier ones. Save combinations as combos.
- **Variables:** `{{name}}` in URLs, headers, bodies and auth. Resolved variables are blue, unresolved ones red, with the current value on hover and `{{` autocompletion. Collection variables, secret variables, and dynamic `{{$guid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt}}`.
- **Scripts:** a pre-request and a post-response JavaScript script per request, to read the request or response and set variables (see [Scripts](#scripts)).
- **Flows:** chain saved requests on a canvas and decide what happens next from each response, for example to sign in before another request (see [Flows](#flows)).
- **Per-request environments:** optionally remember which environments each request uses (Settings).
- **Collections and history:** nested folders, drag and drop, search, tabs, history of sent requests.
- **Code generation:** cURL, Java (Unirest, OkHttp, java.net.http), JavaScript (fetch, Axios), Python, Go, PHP, C# and Ruby.
- **Import and export:** cURL, Postman collections, Postman environments, RequestMan's own JSON formats for collections and environments, and flow files. Combinations of environments export to Postman as one merged environment. Secret values are left out unless you ask for them.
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

The installers are not code-signed, so Windows SmartScreen and macOS Gatekeeper warn on first launch. On Windows choose "More info" then "Run anyway". On macOS right-click the app and choose Open.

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

## Flows

A flow is a small diagram that runs saved requests one after another and decides what to do next from each response. The typical use is an authorization flow that a request runs before it is sent.

Open the **Flows** tab in the sidebar and press **+** to create one. On the canvas:

- **Start** is where the flow begins. Every flow needs a path from Start to a Final block.
- **Request** runs one of your saved requests (**+ Request** opens a searchable tree of your collections). It has two exits: **Done** when a response came back (of any status, a 404 is still a response) and **Failed** when there was no response (network error, bad URL, a script that threw). Pick the environments the step uses, or use the ones selected at the top.
- **Decision** checks its branches from the top and follows the first one that matches, or **Else**. A branch has one or more conditions, combined with all or any.
- **Final** ends the flow as a **success** or a **failure**, with an optional message and **output variables**.

Add blocks with the toolbar. A new block attaches itself to the block you have selected. To connect by hand, drag from a dot on a block's right edge to another block, or use the link button in the block's settings. Open (unconnected) dots pulse. The trash button deletes a block.

### Reading earlier responses

Each request block has a name (its key). Later blocks, and decisions, can read its response:

| Write | Gives |
| --- | --- |
| `{{steps.login.status}}` | status code of the step named `login` |
| `{{steps.login.body.data.token}}` | a field of its JSON body (arrays: `items.0.id`) |
| `{{steps.login.header.content-type}}` | a response header |
| `{{prev.status}}` | same, for the request that ran just before |

These work in a request's URL, headers and body (when the request runs inside a flow), in conditions, and in Final messages and outputs.

### Conditions

A condition checks the **status code**, a **body field**, a **header**, the **response time**, a **variable**, or a **JavaScript expression**, by default on the previous request or on any named step. Operators: exists, does not exist, is empty, equals, does not equal, contains, starts with, ends with, matches a pattern, less than, at most, greater than, at least, in range (`200-299`), is one of (`401, 403`), is a number, is text, is true, is false. Numbers compare as numbers. The value may use `{{variables}}`.

An expression is a script in the same sandbox as [Scripts](#scripts) with the earlier steps available, for example `rm.flow.steps.login.json.role === "admin"`. Its truthiness is the answer.

### Running a flow

Press **Run**. It sends real requests with the selected environments and fills in a trace: each step with its status and time, which branch each decision took and what every condition found, and where it ended. The path it took is highlighted on the canvas. The **Problems** list shows what must be fixed first: unconnected exits, a missing Final block, duplicate step names, references to steps that do not exist, and so on. There are no loops in this version, and a run stops after 100 blocks.

A Final block's output variables can be kept as variables until the app closes (like script variables) and, optionally, saved into the selected environment with the highest priority.

### Running a flow before a request

Open a request's **Flow** tab and choose a flow. Choose when it runs: every send, once after the app starts, or only while a variable (such as `token`) has no value. Choose what happens if the flow ends in failure or cannot finish: do not send the request (and show why), or send it anyway. The flow runs before the request's pre-request script, so what it sets is available to both.

A request cannot run a flow that contains it, directly or through other flows. Those flows are greyed out, and a request that runs a flow is greyed out when you add requests to that flow. When a flow contains a request that has its own flow, a checkbox on the block decides whether that request's flow runs first (off by default).

### Export and import

**Export** in the flow toolbar produces a file with the flow, the saved requests its blocks use, and any flows those requests run first. **Import** accepts it and adds the requests as a new collection and the flows next to your own, with a request's pre-flow reconnected. Collection exports do not include flows. Environments and secret values are never included.

## Where data is stored

Everything is saved in one SQLite database, `requestman.db`, in the app's data directory (on Linux, `~/.local/share/com.requestman.app`; on macOS, `~/Library/Application Support/com.requestman.app`; on Windows, `%APPDATA%\com.requestman.app`). Collections, folders, requests, environments and their variables, combos, flows and their blocks, history, settings and open tabs each have their own tables. Every save is one transaction, so a crash cannot leave half a save. You can open the file with any SQLite tool to look at your data, and back it up by copying it while the app is closed (it also creates `requestman.db-wal` and `-shm` files next to it while running).

Earlier versions kept one JSON file per kind of data. The first time the new version starts it moves those files into the database and keeps the originals in a `legacy-json` folder as a backup. If one of them cannot be read, it is left where it is and the app tells you instead of starting empty.

Secret values and credentials you type into requests are stored in the database as plain text.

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

## License

See [LICENSE](LICENSE).

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## Project layout

```
src/            React UI (components, zustand stores, lib/ for pure logic and tests)
src-tauri/      Rust backend: HTTP sender (http.rs) and SQLite storage (db.rs, store.rs)
public/images/  Logos
```
