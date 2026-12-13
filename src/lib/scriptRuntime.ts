import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import { shouldInterruptAfterDeadline } from "quickjs-emscripten-core";

/**
 * Pre-request and post-response scripts run inside QuickJS compiled to WebAssembly. The script gets
 * plain data in and hands plain data back, and has no access to the page, the network, the files
 * or the app's IPC, so a script from an imported collection cannot do harm beyond its own request.
 */

export interface ScriptRequest {
  method: string;
  url: string;
  headers: { key: string; value: string }[];
  /** Raw body text. Empty for form bodies. */
  body: string;
}

export interface ScriptResponse {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  timeMs: number;
  sizeBytes: number;
}

export interface ScriptInput {
  phase: "pre" | "post";
  request: ScriptRequest;
  response?: ScriptResponse;
  /** Variables set by scripts earlier in this session. */
  variables: Record<string, string>;
  /** Every variable currently in effect (collection variables and environments), read-only. */
  resolved: Record<string, string>;
  /** The environment `rm.env` writes to: the highest-priority selected one. Null when none is selected. */
  env: { name: string; variables: Record<string, string> } | null;
  /** Results of the earlier request blocks of a flow, for flow expressions: rm.flow.steps.login.status. */
  flow?: { steps: Record<string, unknown>; prev: string | null };
}

export interface ScriptResult {
  request: ScriptRequest;
  variables: Record<string, string>;
  env: Record<string, string> | null;
  logs: string[];
  error: string | null;
}

export const SCRIPT_TIME_LIMIT_MS = 2000;

const PRELUDE = String.raw`
(function () {
  var input = JSON.parse(globalThis.__input);
  var logs = [];
  var vars = input.variables;
  var envVars = input.env ? input.env.variables : null;
  var resolved = input.resolved;
  var str = function (v) {
    if (v === undefined || v === null) return "";
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  };
  var show = function (a) {
    if (typeof a === "string") return a;
    try { var j = JSON.stringify(a); return j === undefined ? String(a) : j; } catch (e) { return String(a); }
  };
  var logger = function () { logs.push(Array.prototype.map.call(arguments, show).join(" ")); };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  var req = { method: input.request.method, url: input.request.url, body: input.request.body };
  var headerRows = input.request.headers.map(function (h) { return { key: h.key, value: h.value }; });
  var find = function (name) {
    var n = String(name).toLowerCase();
    for (var i = 0; i < headerRows.length; i++) if (headerRows[i].key.toLowerCase() === n) return i;
    return -1;
  };
  var headers = {
    get: function (name) { var i = find(name); return i < 0 ? undefined : headerRows[i].value; },
    has: function (name) { return find(name) >= 0; },
    set: function (name, value) {
      var i = find(name);
      if (i < 0) headerRows.push({ key: String(name), value: str(value) });
      else headerRows[i].value = str(value);
    },
    remove: function (name) { var i = find(name); if (i >= 0) headerRows.splice(i, 1); },
    all: function () { return headerRows.map(function (h) { return { key: h.key, value: h.value }; }); }
  };
  Object.defineProperty(req, "headers", { value: headers, enumerable: true });
  req.json = function () { return JSON.parse(req.body); };

  var lookup = function (key) {
    if (has(vars, key)) return vars[key];
    if (has(resolved, key)) return resolved[key];
    return undefined;
  };
  var variables = {
    get: lookup,
    set: function (key, value) { vars[String(key)] = str(value); },
    unset: function (key) { delete vars[String(key)]; },
    has: function (key) { return lookup(String(key)) !== undefined; }
  };
  var noEnv = function () { throw new Error("No environment is selected. Pick one in the environment picker to use rm.env."); };
  var env = {
    name: input.env ? input.env.name : undefined,
    get: function (key) { return envVars && has(envVars, key) ? envVars[key] : undefined; },
    set: function (key, value) { if (!envVars) noEnv(); envVars[String(key)] = str(value); },
    unset: function (key) { if (!envVars) noEnv(); delete envVars[String(key)]; }
  };

  var rm = {
    phase: input.phase,
    request: req,
    variables: variables,
    env: env,
    log: logger,
    resolve: function (text) {
      return String(text).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, function (whole, name) {
        var v = lookup(name);
        return v === undefined ? whole : v;
      });
    },
    uuid: function () {
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
        var r = Math.floor(Math.random() * 16);
        return (c === "x" ? r : (r & 3) | 8).toString(16);
      });
    }
  };

  if (input.response) {
    var r = input.response;
    var rh = r.headers;
    var rfind = function (name) {
      var n = String(name).toLowerCase();
      for (var i = 0; i < rh.length; i++) if (rh[i][0].toLowerCase() === n) return rh[i][1];
      return undefined;
    };
    rm.response = {
      status: r.status,
      statusText: r.statusText,
      ok: r.status >= 200 && r.status < 300,
      timeMs: r.timeMs,
      size: r.sizeBytes,
      body: r.body,
      text: function () { return r.body; },
      json: function () { return JSON.parse(r.body); },
      headers: {
        get: rfind,
        has: function (name) { return rfind(name) !== undefined; },
        all: function () { return rh.map(function (h) { return { key: h[0], value: h[1] }; }); }
      }
    };
  }

  if (input.flow) rm.flow = input.flow;
  globalThis.rm = rm;
  globalThis.console = { log: logger, info: logger, warn: logger, error: logger };
  globalThis.__output = function () {
    return JSON.stringify({
      request: { method: req.method, url: req.url, headers: headerRows, body: req.body },
      variables: vars,
      env: envVars,
      logs: logs
    });
  };
})();
`;

const errorText = (e: unknown): string => {
  if (e && typeof e === "object") {
    const { name, message } = e as { name?: string; message?: string };
    if (message) return name && name !== "Error" ? `${name}: ${message}` : message;
  }
  return String(e);
};

/** Run one script. Never throws: problems come back in `error`, together with whatever the script logged. */
export function runScript(qjs: QuickJSWASMModule, code: string, input: ScriptInput): ScriptResult {
  const fail = (error: string): ScriptResult => ({ request: input.request, variables: input.variables, env: input.env?.variables ?? null, logs: [], error });
  const rt = qjs.newRuntime();
  try {
    rt.setMemoryLimit(32 * 1024 * 1024);
    rt.setMaxStackSize(512 * 1024);
    rt.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + SCRIPT_TIME_LIMIT_MS));
    const vm = rt.newContext();
    try {
      const data = vm.newString(JSON.stringify(input));
      vm.setProp(vm.global, "__input", data);
      data.dispose();
      const pre = vm.evalCode(PRELUDE, "prelude.js");
      if (pre.error) {
        const msg = errorText(vm.dump(pre.error));
        pre.error.dispose();
        return fail(`Script runtime failed to start: ${msg}`);
      }
      pre.value.dispose();

      let error: string | null = null;
      const run = vm.evalCode(code, "script.js");
      if (run.error) {
        error = errorText(vm.dump(run.error));
        run.error.dispose();
        if (/interrupted/i.test(error)) error = `Script took longer than ${SCRIPT_TIME_LIMIT_MS / 1000} seconds and was stopped.`;
      } else run.value.dispose();

      // Collect results even after an error so logs and the changes made before it are not lost.
      const out = vm.evalCode("__output()", "output.js");
      if (out.error) {
        out.error.dispose();
        return fail(error ?? "Script output could not be read.");
      }
      const json = vm.getString(out.value);
      out.value.dispose();
      const parsed = JSON.parse(json) as Omit<ScriptResult, "error">;
      return { ...parsed, error };
    } finally {
      vm.dispose();
    }
  } catch (e) {
    return fail(errorText(e));
  } finally {
    rt.dispose();
  }
}
