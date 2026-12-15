import pkg from "../../package.json";
import { interpolate, type ResolvedVar } from "./resolve";

const APP_VERSION = pkg.version;
import type { RequestItem } from "./types";

/** A header RequestMan sends that the user did not type in the Headers tab. */
export interface AutoHeader {
  key: string;
  value: string;
  /** Where it comes from, shown next to it. */
  source: string;
}

export interface BuiltRequest {
  method: string;
  url: string;
  headers: { key: string; value: string }[];
  body?: string;
  /** Rows of a multipart/form-data body. File rows carry a path that Rust reads from disk. */
  multipart?: { name: string; value: string; isFile: boolean }[];
  /** Variable names that could not be resolved, left as typed. */
  missing: string[];
  /** Headers generated from the Auth and Body tabs (already included in `headers`). */
  auto: AutoHeader[];
}

function base64(s: string): string {
  let bin = "";
  new TextEncoder().encode(s).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

/** Every piece of text in a request that may contain {{variables}} (enabled rows only). */
export function requestTexts(req: RequestItem): string[] {
  const rows = req.headers.filter((r) => r.enabled && r.key.trim()).flatMap((r) => [r.key, r.value]);
  const a = req.auth;
  const auth =
    a.type === "bearer"
      ? [a.token]
      : a.type === "basic"
        ? [a.username, a.password]
        : a.type === "apikey"
          ? [a.key, a.value]
          : a.type === "oauth2"
            ? [a.accessToken]
            : [];
  const b = req.body;
  const body =
    b.type === "none"
      ? []
      : b.type === "urlencoded" || b.type === "form-data"
        ? b.fields.filter((f) => f.enabled && f.key.trim()).flatMap((f) => (f.kind === "file" ? [f.key] : [f.key, f.value]))
        : [b.content];
  return [req.url, ...rows, ...body, ...auth];
}

/** Is the text the beginning of "http://" or "https://", typed so far? */
export const isPartialScheme = (text: string): boolean => {
  const t = text.trim().toLowerCase();
  return t !== "" && ["http://", "https://"].some((s) => s.startsWith(t));
};

export function buildRequest(req: RequestItem, vars: ResolvedVar[]): BuiltRequest {
  const missing = new Set<string>();
  const fill = (text: string) => {
    const r = interpolate(text, vars);
    r.missing.forEach((m) => missing.add(m));
    return r.text;
  };

  // Spaces around a value (easy to type by accident) must not break the URL, so trim values used in it.
  const urlVars = vars.map((v) => ({ ...v, value: v.value.trim() }));
  const urlFill = interpolate(req.url, urlVars);
  urlFill.missing.forEach((m) => missing.add(m));
  let url = urlFill.text.trim();

  // Enabled params are kept in the URL itself (see urlParams.ts), so only the API key goes in here.
  const query: string[] = [];
  if (req.auth.type === "apikey" && req.auth.in === "query" && req.auth.key.trim()) {
    query.push(`${encodeURIComponent(fill(req.auth.key))}=${encodeURIComponent(fill(req.auth.value))}`);
  }
  if (query.length) {
    const hash = url.indexOf("#");
    const head = hash >= 0 ? url.slice(0, hash) : url;
    const frag = hash >= 0 ? url.slice(hash) : "";
    const glue = head.includes("?") ? (/[?&]$/.test(head) ? "" : "&") : "?";
    url = head + glue + query.join("&") + frag;
  }
  // Like Postman, assume http:// when no scheme is given (handy for localhost). Not while the user is
  // still typing the scheme itself ("ht", "http:", "https:/"), or "http" would turn into "http://http".
  if (url && !url.includes("{{") && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !isPartialScheme(url)) url = `http://${url}`;

  const headers = req.headers
    .filter((h) => h.enabled && h.key.trim())
    .map((h) => ({ key: fill(h.key).trim(), value: fill(h.value) }));
  const has = (name: string) => headers.some((h) => h.key.toLowerCase() === name);
  const auto: AutoHeader[] = [];
  const addAuto = (key: string, value: string, source: string) => {
    headers.push({ key, value });
    auto.push({ key, value, source });
  };

  if (req.auth.type === "apikey" && req.auth.in === "header" && req.auth.key.trim() && !has(req.auth.key.trim().toLowerCase())) {
    addAuto(fill(req.auth.key).trim(), fill(req.auth.value), "Auth tab");
  }
  if (!has("authorization")) {
    if (req.auth.type === "oauth2" && req.auth.accessToken) {
      addAuto("Authorization", `Bearer ${fill(req.auth.accessToken)}`, "Auth tab");
    } else if (req.auth.type === "bearer" && req.auth.token) {
      addAuto("Authorization", `Bearer ${fill(req.auth.token)}`, "Auth tab");
    } else if (req.auth.type === "basic" && (req.auth.username || req.auth.password)) {
      addAuto("Authorization", `Basic ${base64(`${fill(req.auth.username)}:${fill(req.auth.password)}`)}`, "Auth tab");
    }
  }

  let body: string | undefined;
  let multipart: BuiltRequest["multipart"];
  const b = req.body;
  const live = b.fields.filter((f) => f.enabled && f.key.trim());
  if (b.type === "urlencoded") {
    if (live.length) {
      body = live.map((f) => `${encodeURIComponent(fill(f.key))}=${encodeURIComponent(fill(f.value))}`).join("&");
      if (!has("content-type")) addAuto("Content-Type", "application/x-www-form-urlencoded", "Body tab");
    }
  } else if (b.type === "form-data") {
    if (live.length) {
      multipart = live.map((f) => ({ name: fill(f.key), value: fill(f.value), isFile: f.kind === "file" }));
      // The boundary is generated at send time, so Content-Type is set by the sender, not listed here.
    }
  } else if (b.type !== "none" && b.content !== "") {
    body = fill(b.content);
    if (!has("content-type")) {
      addAuto("Content-Type", b.type === "json" ? "application/json" : b.type === "xml" ? "application/xml" : "text/plain", "Body tab");
    }
  }

  return { method: req.method, url, headers, body, multipart, missing: [...missing], auto };
}

/** A problem with the final URL that would stop the request from being sent, or null when it looks fine. */
export function validateUrl(url: string, missing: string[]): string | null {
  const hint = missing.length ? ` Unresolved variables: ${missing.join(", ")}. Select an environment that defines them.` : "";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `Invalid URL “${url}”.${hint}`;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return `Unsupported scheme “${parsed.protocol.replace(":", "")}”. Only http and https are supported.`;
  return null;
}

/** Matches the User-Agent the Rust side sets on every request. */
export const USER_AGENT = `RequestMan/${APP_VERSION}`;

/**
 * Every header sent besides the ones typed in the Headers tab, like Postman's "hidden" headers:
 * those from the Auth and Body tabs, plus the ones added at the transport level. A header you add
 * yourself with the same name replaces the automatic one, so it is left out here.
 */
export function hiddenHeaders(built: BuiltRequest): AutoHeader[] {
  const typed = new Set(built.headers.filter((h) => !built.auto.some((a) => a.key === h.key && a.value === h.value)).map((h) => h.key.toLowerCase()));
  const implicit: AutoHeader[] = [];
  try {
    implicit.push({ key: "Host", value: new URL(built.url).host, source: "From the URL" });
  } catch {
    /* no valid URL yet, so no Host */
  }
  implicit.push({ key: "User-Agent", value: USER_AGENT, source: "RequestMan" }, { key: "Accept", value: "*/*", source: "RequestMan" });
  const bodyless = built.body === undefined && !built.multipart && !["POST", "PUT", "PATCH"].includes(built.method);
  if (built.multipart) {
    implicit.push({ key: "Content-Type", value: "multipart/form-data; boundary=…", source: "Body tab" });
  } else if (!bodyless) {
    implicit.push({ key: "Content-Length", value: String(new TextEncoder().encode(built.body ?? "").length), source: "Calculated from the body" });
  }
  const order = ["host", "user-agent", "accept", "content-type", "content-length", "authorization"];
  return [...implicit, ...built.auto]
    .filter((h) => !typed.has(h.key.toLowerCase()))
    .sort((a, b) => order.indexOf(a.key.toLowerCase()) - order.indexOf(b.key.toLowerCase()));
}
