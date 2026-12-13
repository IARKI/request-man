import { fromPostmanEnv, fromRequestManEnvs, isPostmanEnv, isRequestManEnvs, type ImportedEnvs } from "./envExport";
import { normalizeRequest } from "./normalize";
import { newFolder } from "./tree";
import { fromFlowBundle, isFlowBundle } from "./flowExport";
import type { Flow } from "./flowTypes";
import type { Auth, Body, BodyField, Folder, KeyValue, Method, RequestItem, Variable } from "./types";

const id = () => crypto.randomUUID();
const kv = (key: string, value: string, enabled = true): KeyValue => ({ id: id(), key, value, enabled });
const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const asMethod = (m: string): Method => (METHODS.includes(m.toUpperCase() as Method) ? (m.toUpperCase() as Method) : "GET");

const blank = (name: string): RequestItem => ({ id: id(), name, method: "GET", url: "", params: [], headers: [], body: { type: "none", content: "", fields: [] }, auth: { type: "none" } });

/** Finish a request: derive its params from the URL's query, like the editor does. */
function finish(r: RequestItem): RequestItem {
  const n = normalizeRequest(r);
  const q = n.url.indexOf("?");
  const params = q >= 0 ? n.url.slice(q + 1).split("#")[0].split("&").filter(Boolean).map((s) => {
    const e = s.indexOf("=");
    const d = (x: string) => { try { return decodeURIComponent(x); } catch { return x; } };
    return kv(d(e >= 0 ? s.slice(0, e) : s), d(e >= 0 ? s.slice(e + 1) : ""));
  }) : [];
  return { ...n, params };
}

/* ---------------------------------- cURL ---------------------------------- */

/** Split a shell command into words, honouring quotes, $'…' strings and backslash line breaks. */
export function shellWords(input: string): string[] {
  const s = input.replace(/\\\r?\n/g, " ").trim();
  const out: string[] = [];
  let cur = "";
  let has = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || (c === "$" && s[i + 1] === "'")) {
      const ansi = c === "$";
      if (ansi) i++;
      i++;
      for (; i < s.length && s[i] !== "'"; i++) {
        if (ansi && s[i] === "\\" && i + 1 < s.length) {
          const n = s[++i];
          cur += n === "n" ? "\n" : n === "t" ? "\t" : n === "r" ? "\r" : n;
        } else cur += s[i];
      }
      has = true;
    } else if (c === '"') {
      i++;
      for (; i < s.length && s[i] !== '"'; i++) {
        if (s[i] === "\\" && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) i++;
        cur += s[i];
      }
      has = true;
    } else if (c === "\\" && i + 1 < s.length) {
      cur += s[++i];
      has = true;
    } else if (/\s/.test(c)) {
      if (has) out.push(cur);
      cur = "";
      has = false;
    } else {
      cur += c;
      has = true;
    }
  }
  if (has) out.push(cur);
  return out;
}

export function parseCurl(command: string): RequestItem {
  const w = shellWords(command);
  if (w[0] !== "curl") throw new Error("This does not look like a cURL command: it should start with “curl”.");
  let method: string | null = null;
  let url = "";
  const headers: KeyValue[] = [];
  const data: string[] = [];
  const form: BodyField[] = [];
  let basic: { username: string; password: string } | null = null;
  let forceGet = false;

  const value = (i: number) => {
    if (i + 1 >= w.length) throw new Error(`The option ${w[i]} needs a value.`);
    return w[i + 1];
  };
  for (let i = 1; i < w.length; i++) {
    const a = w[i];
    const eq = a.startsWith("--") && a.includes("=") ? a.indexOf("=") : -1;
    const opt = eq > 0 ? a.slice(0, eq) : a;
    const inline = eq > 0 ? a.slice(eq + 1) : null;
    const take = () => {
      if (inline !== null) return inline;
      const v = value(i);
      i++;
      return v;
    };
    if (opt === "-X" || opt === "--request") method = take();
    else if (opt === "-H" || opt === "--header") {
      const h = take();
      const c = h.indexOf(":");
      if (c > 0) headers.push(kv(h.slice(0, c).trim(), h.slice(c + 1).trim()));
    } else if (["-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--data-urlencode"].includes(opt)) data.push(take());
    else if (opt === "-F" || opt === "--form" || opt === "--form-string") {
      const f = take();
      const c = f.indexOf("=");
      const v = f.slice(c + 1);
      form.push({ ...kv(f.slice(0, c), v.startsWith("@") ? v.slice(1) : v), kind: v.startsWith("@") ? "file" : "text" });
    } else if (opt === "-u" || opt === "--user") {
      const u = take();
      const c = u.indexOf(":");
      basic = { username: c >= 0 ? u.slice(0, c) : u, password: c >= 0 ? u.slice(c + 1) : "" };
    } else if (opt === "-A" || opt === "--user-agent") headers.push(kv("User-Agent", take()));
    else if (opt === "-b" || opt === "--cookie") headers.push(kv("Cookie", take()));
    else if (opt === "-e" || opt === "--referer") headers.push(kv("Referer", take()));
    else if (opt === "--url") url = take();
    else if (opt === "-G" || opt === "--get") forceGet = true;
    else if (opt === "-I" || opt === "--head") method = "HEAD";
    else if (["-o", "--output", "-m", "--max-time", "--connect-timeout", "-w", "--write-out", "--proxy", "-x", "--cacert", "--cert", "--key", "-c", "--cookie-jar"].includes(opt)) take();
    else if (opt.startsWith("-")) continue; // flags with no meaning here: -L -k -s -v --compressed …
    else if (!url) url = a;
  }
  if (!url) throw new Error("No URL found in the cURL command.");

  const r = blank("Imported request");
  r.url = url;
  if (forceGet && data.length) r.url += (url.includes("?") ? "&" : "?") + data.join("&");
  r.headers = headers;
  const ct = headers.find((h) => h.key.toLowerCase() === "content-type")?.value.toLowerCase() ?? "";
  if (form.length) {
    r.body = { type: "form-data", content: "", fields: form };
  } else if (data.length && !forceGet) {
    const text = data.join("&");
    if (ct.includes("x-www-form-urlencoded")) {
      r.body = { type: "urlencoded", content: "", fields: text.split("&").filter(Boolean).map((p) => { const e = p.indexOf("="); return { ...kv(e >= 0 ? p.slice(0, e) : p, e >= 0 ? p.slice(e + 1) : ""), kind: "text" as const }; }) };
      r.headers = headers.filter((h) => h.key.toLowerCase() !== "content-type");
    } else {
      const type: Body["type"] = ct.includes("json") || /^\s*[[{]/.test(text) ? "json" : ct.includes("xml") ? "xml" : "text";
      r.body = { type, content: text, fields: [] };
      if (type === "json" || type === "xml" || (type === "text" && !ct)) r.headers = headers.filter((h) => h.key.toLowerCase() !== "content-type" || (type === "text" && !!ct));
    }
  }
  r.method = asMethod(method ?? (r.body.type !== "none" ? "POST" : "GET"));
  if (basic) r.auth = { type: "basic", ...basic };
  try {
    r.name = new URL(url).pathname.replace(/\/$/, "").split("/").pop() || new URL(url).host;
  } catch {
    /* keep the default name */
  }
  return finish(r);
}

/** Render a request as a cURL command (variables stay as {{names}}). */
export function toCurl(r: RequestItem): string {
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const parts = [`curl -X ${r.method} ${q(r.url)}`];
  r.headers.filter((h) => h.enabled && h.key.trim()).forEach((h) => parts.push(`-H ${q(`${h.key}: ${h.value}`)}`));
  const a = r.auth;
  if (a.type === "bearer") parts.push(`-H ${q(`Authorization: Bearer ${a.token}`)}`);
  if (a.type === "oauth2") parts.push(`-H ${q(`Authorization: Bearer ${a.accessToken}`)}`);
  if (a.type === "basic") parts.push(`-u ${q(`${a.username}:${a.password}`)}`);
  if (a.type === "apikey" && a.in === "header") parts.push(`-H ${q(`${a.key}: ${a.value}`)}`);
  const b = r.body;
  const rows = b.fields.filter((f) => f.enabled && f.key.trim());
  if (b.type === "json") parts.push(`-H 'Content-Type: application/json'`);
  if (b.type === "xml") parts.push(`-H 'Content-Type: application/xml'`);
  if (b.type === "json" || b.type === "text" || b.type === "xml") {
    if (b.content) parts.push(`-d ${q(b.content)}`);
  } else if (b.type === "urlencoded") rows.forEach((f) => parts.push(`--data-urlencode ${q(`${f.key}=${f.value}`)}`));
  else if (b.type === "form-data") rows.forEach((f) => parts.push(`-F ${q(`${f.key}=${f.kind === "file" ? "@" : ""}${f.value}`)}`));
  return parts.join(" \\\n  ");
}

/* --------------------------------- Postman -------------------------------- */

type PM = Record<string, unknown>;
const arr = (v: unknown): PM[] => (Array.isArray(v) ? (v as PM[]) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const pmGet = (list: unknown, key: string) => str(arr(list).find((x) => x.key === key)?.value);

function pmAuth(a: unknown): Auth {
  const o = (a ?? {}) as PM;
  switch (o.type) {
    case "bearer":
      return { type: "bearer", token: pmGet(o.bearer, "token") };
    case "basic":
      return { type: "basic", username: pmGet(o.basic, "username"), password: pmGet(o.basic, "password") };
    case "apikey":
      return { type: "apikey", key: pmGet(o.apikey, "key"), value: pmGet(o.apikey, "value"), in: pmGet(o.apikey, "in") === "query" ? "query" : "header" };
    default:
      return { type: "none" };
  }
}

function pmRequest(item: PM): RequestItem {
  const req = (typeof item.request === "string" ? { url: item.request, method: "GET" } : (item.request ?? {})) as PM;
  const r = blank(str(item.name) || "Request");
  r.method = asMethod(str(req.method) || "GET");
  r.url = typeof req.url === "string" ? req.url : str((req.url as PM | undefined)?.raw);
  r.headers = arr(req.header).map((h) => kv(str(h.key), str(h.value), h.disabled !== true));
  const b = (req.body ?? {}) as PM;
  const fields = (l: unknown): BodyField[] => arr(l).map((f) => ({ ...kv(str(f.key), f.type === "file" ? str(f.src) : str(f.value), f.disabled !== true), kind: f.type === "file" ? ("file" as const) : ("text" as const) }));
  if (b.mode === "raw") {
    const lang = str(((b.options as PM | undefined)?.raw as PM | undefined)?.language);
    r.body = { type: lang === "json" ? "json" : lang === "xml" ? "xml" : "text", content: str(b.raw), fields: [] };
  } else if (b.mode === "urlencoded") r.body = { type: "urlencoded", content: "", fields: fields(b.urlencoded) };
  else if (b.mode === "formdata") r.body = { type: "form-data", content: "", fields: fields(b.formdata) };
  r.auth = pmAuth(req.auth ?? item.auth);
  return finish(r);
}

function pmFolder(item: PM): Folder {
  const f = newFolder(str(item.name) || "Folder");
  for (const child of arr(item.item)) {
    if (Array.isArray(child.item)) f.folders.push(pmFolder(child));
    else f.requests.push(pmRequest(child));
  }
  return f;
}

/** Postman collection v2.x → one top-level collection. */
export function fromPostman(json: unknown): Folder {
  const root = json as PM;
  const info = (root?.info ?? {}) as PM;
  if (!Array.isArray(root?.item)) throw new Error("This is not a Postman collection: it has no “item” list.");
  const f = pmFolder({ name: str(info.name) || "Imported collection", item: root.item });
  const variables: Variable[] = arr(root.variable).filter((v) => str(v.key)).map((v) => ({ key: str(v.key), value: str(v.value), secret: false }));
  if (variables.length) f.variables = variables;
  return f;
}

function pmItemOf(r: RequestItem): PM {
  const b = r.body;
  const rows = (fs: BodyField[], file: boolean) => fs.map((f) => ({ key: f.key, ...(file && f.kind === "file" ? { type: "file", src: f.value } : { value: f.value, ...(file ? { type: "text" } : {}) }), ...(f.enabled ? {} : { disabled: true }) }));
  const body: PM | undefined =
    b.type === "none" ? undefined : b.type === "urlencoded" ? { mode: "urlencoded", urlencoded: rows(b.fields, false) } : b.type === "form-data" ? { mode: "formdata", formdata: rows(b.fields, true) } : { mode: "raw", raw: b.content, options: { raw: { language: b.type === "json" ? "json" : b.type === "xml" ? "xml" : "text" } } };
  const a = r.auth;
  const auth: PM | undefined =
    a.type === "bearer" ? { type: "bearer", bearer: [{ key: "token", value: a.token, type: "string" }] }
    : a.type === "basic" ? { type: "basic", basic: [{ key: "username", value: a.username }, { key: "password", value: a.password }] }
    : a.type === "apikey" ? { type: "apikey", apikey: [{ key: "key", value: a.key }, { key: "value", value: a.value }, { key: "in", value: a.in }] }
    : a.type === "oauth2" ? { type: "bearer", bearer: [{ key: "token", value: a.accessToken, type: "string" }] }
    : undefined;
  return {
    name: r.name,
    request: {
      method: r.method,
      header: r.headers.filter((h) => h.key.trim()).map((h) => ({ key: h.key, value: h.value, ...(h.enabled ? {} : { disabled: true }) })),
      url: { raw: r.url },
      ...(body ? { body } : {}),
      ...(auth ? { auth } : {}),
    },
  };
}

function pmFolderOf(f: Folder): PM {
  return { name: f.name, item: [...f.folders.map(pmFolderOf), ...f.requests.map(pmItemOf)] };
}

export function toPostman(f: Folder): PM {
  return {
    info: { name: f.name, schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
    item: pmFolderOf(f).item,
    ...(f.variables?.length ? { variable: f.variables.map((v) => ({ key: v.key, value: v.secret ? "" : v.value })) } : {}),
  };
}


/* -------------------------------- RequestMan ------------------------------- */

export const REQUESTMAN_SCHEMA = "https://requestman.app/schema/collection/v1.json";

const rmRows = (rows: KeyValue[]) => rows.filter((r) => r.key.trim() !== "").map((r) => ({ key: r.key, value: r.value, ...(r.enabled ? {} : { disabled: true }) }));

export function rmItem(r: RequestItem): PM {
  const b = r.body;
  const body: PM =
    b.type === "none"
      ? { mode: "none" }
      : b.type === "urlencoded"
        ? { mode: "urlencoded", urlencoded: b.fields.map((f) => ({ key: f.key, value: f.value, ...(f.enabled ? {} : { disabled: true }) })) }
        : b.type === "form-data"
          ? { mode: "formdata", formdata: b.fields.map((f) => ({ key: f.key, type: f.kind, value: f.value, ...(f.enabled ? {} : { disabled: true }) })) }
          : { mode: "raw", raw: b.content, language: b.type };
  const event = [
    ...(r.preScript?.trim() ? [{ listen: "prerequest", script: { type: "text/javascript", exec: r.preScript.split("\n") } }] : []),
    ...(r.postScript?.trim() ? [{ listen: "postresponse", script: { type: "text/javascript", exec: r.postScript.split("\n") } }] : []),
  ];
  return {
    name: r.name,
    ...(event.length ? { event } : {}),
    request: {
      method: r.method,
      header: rmRows(r.headers),
      url: { raw: r.url, query: rmRows(r.params) },
      body,
      auth: r.auth,
    },
  };
}

function rmFolder(f: Folder): PM {
  return { name: f.name, item: [...f.folders.map(rmFolder), ...f.requests.map(rmItem)] };
}

/**
 * RequestMan's own collection format. It keeps Postman's shape (info, item, request, header, url,
 * body, variable) so it is easy to read and convert, but describes RequestMan's features directly:
 * all body types, native auth objects (API key, OAuth 2.0), and typed variables. Secret variable
 * values are left empty. Everything else you typed into a request is included as is.
 */
export function toRequestMan(f: Folder): PM {
  return {
    info: { name: f.name, schema: REQUESTMAN_SCHEMA, version: 1 },
    ...(f.variables?.length ? { variable: f.variables.map((v) => ({ key: v.key, value: v.secret ? "" : v.value, type: v.secret ? "secret" : "default" })) } : {}),
    item: rmFolder(f).item,
  };
}

export function rmRequest(item: PM): RequestItem {
  const req = (item.request ?? {}) as PM;
  const r = blank(str(item.name) || "Request");
  r.method = asMethod(str(req.method) || "GET");
  r.url = str((req.url as PM | undefined)?.raw);
  r.headers = arr(req.header).map((h) => kv(str(h.key), str(h.value), h.disabled !== true));
  const b = (req.body ?? {}) as PM;
  const field = (f: PM): BodyField => ({ ...kv(str(f.key), str(f.value), f.disabled !== true), kind: f.type === "file" ? "file" : "text" });
  if (b.mode === "raw") r.body = { type: (["json", "text", "xml"] as const).find((t) => t === b.language) ?? "text", content: str(b.raw), fields: [] };
  else if (b.mode === "urlencoded") r.body = { type: "urlencoded", content: "", fields: arr(b.urlencoded).map(field) };
  else if (b.mode === "formdata") r.body = { type: "form-data", content: "", fields: arr(b.formdata).map(field) };
  for (const e of arr(item.event)) {
    const exec = (e.script as PM | undefined)?.exec;
    const code = Array.isArray(exec) ? exec.map(str).join("\n") : str(exec);
    if (e.listen === "prerequest") r.preScript = code;
    else if (e.listen === "postresponse") r.postScript = code;
  }
  const a = (req.auth ?? {}) as PM;
  const t = a.type;
  if (t === "bearer") r.auth = { type: "bearer", token: str(a.token) };
  else if (t === "basic") r.auth = { type: "basic", username: str(a.username), password: str(a.password) };
  else if (t === "apikey") r.auth = { type: "apikey", key: str(a.key), value: str(a.value), in: a.in === "query" ? "query" : "header" };
  else if (t === "oauth2") r.auth = { type: "oauth2", tokenUrl: str(a.tokenUrl), clientId: str(a.clientId), clientSecret: str(a.clientSecret), scope: str(a.scope), accessToken: str(a.accessToken) };
  return finish(r);
}

function rmFolderIn(item: PM): Folder {
  const f = newFolder(str(item.name) || "Folder");
  for (const child of arr(item.item)) {
    if (Array.isArray(child.item)) f.folders.push(rmFolderIn(child));
    else f.requests.push(rmRequest(child));
  }
  return f;
}

export const isRequestManFormat = (json: unknown): boolean => str(((json as PM)?.info as PM | undefined)?.schema).includes("requestman");

export function fromRequestMan(json: unknown): Folder {
  const root = json as PM;
  if (!isRequestManFormat(json) || !Array.isArray(root.item)) throw new Error("This is not a RequestMan collection.");
  const f = rmFolderIn({ name: str((root.info as PM).name) || "Imported collection", item: root.item });
  const variables: Variable[] = arr(root.variable).filter((v) => str(v.key)).map((v) => ({ key: str(v.key), value: str(v.value), secret: v.type === "secret" }));
  if (variables.length) f.variables = variables;
  return f;
}

/** Decide what pasted or loaded text is and turn it into something to add. */
export type Imported = { kind: "request"; request: RequestItem } | { kind: "collection"; folder: Folder } | { kind: "environments"; envs: ImportedEnvs } | { kind: "flows"; flows: Flow[]; folder: Folder };
export function parseImport(text: string): Imported {
  const t = text.trim();
  if (!t) throw new Error("Nothing to import. Paste a cURL command or a Postman collection.");
  if (t.startsWith("{")) {
    let json: unknown;
    try {
      json = JSON.parse(t);
    } catch {
      throw new Error("This looks like JSON but could not be parsed. Is it complete?");
    }
    if (isFlowBundle(json)) return { kind: "flows", ...fromFlowBundle(json) };
    if (isRequestManEnvs(json)) return { kind: "environments", envs: fromRequestManEnvs(json) };
    if (isPostmanEnv(json)) return { kind: "environments", envs: fromPostmanEnv(json) };
    return { kind: "collection", folder: isRequestManFormat(json) ? fromRequestMan(json) : fromPostman(json) };
  }
  return { kind: "request", request: parseCurl(t) };
}

