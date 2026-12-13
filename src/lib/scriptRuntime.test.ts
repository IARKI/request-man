import { getQuickJS } from "quickjs-emscripten";
import { beforeAll, describe, expect, it } from "vitest";
import { runScript, type ScriptInput } from "./scriptRuntime";
import type { QuickJSWASMModule } from "quickjs-emscripten-core";

let qjs: QuickJSWASMModule;
beforeAll(async () => {
  qjs = await getQuickJS();
});

const input = (over: Partial<ScriptInput> = {}): ScriptInput => ({
  phase: "pre",
  request: { method: "POST", url: "https://x.test/a?b=1", headers: [{ key: "Content-Type", value: "application/json" }], body: '{"n":1}' },
  variables: {},
  resolved: { baseUrl: "https://api.test", token: "abc" },
  env: { name: "Staging", variables: { baseUrl: "https://api.test", old: "1" } },
  ...over,
});
const run = (code: string, over?: Partial<ScriptInput>) => runScript(qjs, code, input(over));

describe("reading the request", () => {
  it("exposes method, url, body and headers", () => {
    const r = run(`rm.log(rm.request.method, rm.request.url, rm.request.json().n, rm.request.headers.get("content-type"), rm.request.headers.has("x"))`);
    expect(r.error).toBeNull();
    expect(r.logs).toEqual(["POST https://x.test/a?b=1 1 application/json false"]);
  });
  it("resolves {{variables}} on demand", () => {
    expect(run(`rm.log(rm.resolve("{{baseUrl}}/users/{{missing}}"))`).logs).toEqual(["https://api.test/users/{{missing}}"]);
  });
});

describe("changing the request", () => {
  it("edits url, method, body and headers", () => {
    const r = run(`
      rm.request.url = rm.request.url + "&c=2";
      rm.request.method = "PUT";
      rm.request.body = JSON.stringify({ n: 2 });
      rm.request.headers.set("X-Id", rm.uuid());
      rm.request.headers.set("content-type", "text/plain");
      rm.request.headers.remove("nothing");
    `);
    expect(r.error).toBeNull();
    expect(r.request.url).toBe("https://x.test/a?b=1&c=2");
    expect(r.request.method).toBe("PUT");
    expect(r.request.body).toBe('{"n":2}');
    expect(r.request.headers.map((h) => h.key)).toEqual(["Content-Type", "X-Id"]);
    expect(r.request.headers[0].value).toBe("text/plain");
    expect(r.request.headers[1].value).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("variables", () => {
  it("sets session variables and reads through to resolved ones", () => {
    const r = run(`rm.variables.set("id", 42); rm.variables.set("tmp", "x"); rm.variables.unset("tmp"); rm.log(rm.variables.get("id"), rm.variables.get("token"), rm.variables.get("nope"))`);
    expect(r.variables).toEqual({ id: "42" });
    expect(r.logs).toEqual(["42 abc undefined"]);
  });
  it("writes the selected environment", () => {
    const r = run(`rm.env.set("token", "new"); rm.env.unset("old"); rm.log(rm.env.name, rm.env.get("baseUrl"))`);
    expect(r.env).toEqual({ baseUrl: "https://api.test", token: "new" });
    expect(r.logs).toEqual(["Staging https://api.test"]);
  });
  it("explains itself when no environment is selected", () => {
    const r = run(`rm.env.set("a", "b")`, { env: null });
    expect(r.error).toMatch(/No environment is selected/);
    expect(r.env).toBeNull();
  });
});

describe("post-response scripts", () => {
  const response = { status: 200, statusText: "OK", headers: [["Content-Type", "application/json"]] as [string, string][], body: '{"token":"t-1","items":[1,2]}', timeMs: 12, sizeBytes: 30 };
  it("reads the response and stores a token", () => {
    const r = run(`
      if (rm.response.ok) rm.env.set("token", rm.response.json().token);
      rm.log(rm.response.status, rm.response.headers.get("content-type"), rm.response.json().items.length);
    `, { phase: "post", response });
    expect(r.error).toBeNull();
    expect(r.env?.token).toBe("t-1");
    expect(r.logs).toEqual(["200 application/json 2"]);
  });
  it("rm.response is absent before sending", () => {
    expect(run(`rm.log(typeof rm.response)`).logs).toEqual(["undefined"]);
  });
});

describe("failures", () => {
  it("reports a thrown error and keeps earlier logs and changes", () => {
    const r = run(`rm.log("before"); rm.variables.set("a", "1"); throw new Error("boom");`);
    expect(r.error).toBe("boom");
    expect(r.logs).toEqual(["before"]);
    expect(r.variables).toEqual({ a: "1" });
  });
  it("reports syntax errors", () => expect(run(`let = = 1`).error).toBeTruthy());
  it("reports invalid JSON from rm.response.json()", () => {
    const r = run(`rm.response.json()`, { phase: "post", response: { status: 200, statusText: "OK", headers: [], body: "<html>", timeMs: 1, sizeBytes: 6 } });
    expect(r.error).toMatch(/JSON|parse|unexpected/i);
  });
  it("stops endless loops", () => {
    const r = run(`while (true) {}`);
    expect(r.error).toMatch(/stopped/);
  }, 10000);
  it("has no access to the host", () => {
    const r = run(`rm.log(typeof window, typeof fetch, typeof document, typeof require, typeof process)`);
    expect(r.logs).toEqual(["undefined undefined undefined undefined undefined"]);
  });
});
