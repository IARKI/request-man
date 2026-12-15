import { describe, expect, it } from "vitest";
import { applyEnvChanges, applyRequestChanges, draftToScriptRequest, envForVariable, writableEnv } from "./scriptApply";
import { buildRequest } from "./buildRequest";
import type { EnvCollection, RequestItem } from "./types";

const draft = (): RequestItem => ({
  id: "r", name: "r", method: "GET", url: "https://x.test", params: [],
  headers: [{ id: "h1", key: "Accept", value: "*/*", enabled: true }, { id: "h2", key: "X-Off", value: "1", enabled: false }],
  body: { type: "json", content: "{}", fields: [] }, auth: { type: "none" },
});

describe("applyEnvChanges", () => {
  it("updates, adds and removes while keeping secret flags", () => {
    const out = applyEnvChanges([{ key: "a", value: "1", secret: true }, { key: "b", value: "2", secret: false }, { key: "", value: "", secret: false }], { a: "9", c: "3" });
    expect(out).toEqual([{ key: "a", value: "9", secret: true }, { key: "", value: "", secret: false }, { key: "c", value: "3", secret: false }]);
  });
});

describe("writableEnv", () => {
  const cols = [
    { id: "c1", name: "A", mode: "one", environments: [{ id: "e1", name: "Stg", color: "", variables: [] }] },
    { id: "c2", name: "B", mode: "many", environments: [{ id: "e2", name: "Acme", color: "", variables: [] }] },
  ] as EnvCollection[];
  it("picks the highest-priority selected environment", () => {
    expect(writableEnv(cols, ["e1", "e2"])?.id).toBe("e2");
    expect(writableEnv(cols, ["e1"])?.id).toBe("e1");
    expect(writableEnv(cols, [])).toBeNull();
  });
});

describe("applyRequestChanges", () => {
  it("applies edits to a copy and keeps disabled headers", () => {
    const d = draft();
    const out = applyRequestChanges(d, { method: "post", url: "https://y.test", headers: [{ key: "accept", value: "text/plain" }, { key: "X-New", value: "1" }], body: '{"a":1}' });
    expect(out.method).toBe("POST");
    expect(out.url).toBe("https://y.test");
    expect(out.headers.map((h) => [h.key, h.value, h.enabled])).toEqual([["accept", "text/plain", true], ["X-New", "1", true], ["X-Off", "1", false]]);
    expect(out.headers[0].id).toBe("h1");
    expect(out.body.content).toBe('{"a":1}');
    expect(d.url).toBe("https://x.test");
  });
  it("rejects an unknown method", () => {
    expect(() => applyRequestChanges(draft(), { ...draftToScriptRequest(draft()), method: "FETCH" })).toThrow(/rm.request.method/);
  });
  it("leaves form bodies alone", () => {
    const d = { ...draft(), body: { type: "urlencoded" as const, content: "", fields: [] } };
    expect(applyRequestChanges(d, { ...draftToScriptRequest(d), body: "ignored" }).body.content).toBe("");
  });
});

describe("script edits reach the sent request", () => {
  it("a header set by a script is in the built request, with variables filled in", () => {
    const out = applyRequestChanges(draft(), { ...draftToScriptRequest(draft()), headers: [{ key: "X-Request-Id", value: "{{id}}" }], url: "https://x.test/{{id}}" });
    const built = buildRequest(out, [{ key: "id", value: "42", secret: false, from: { collection: "", environment: "Script variables", color: "" }, overrides: [] }]);
    expect(built.url).toBe("https://x.test/42");
    expect(built.headers).toContainEqual({ key: "X-Request-Id", value: "42" });
  });
});

describe("envForVariable", () => {
  const env = (id: string, keys: string[]) => ({ id, name: id, color: "", variables: keys.map((key) => ({ key, value: "", secret: false })) });
  const cols = [
    { id: "c1", name: "A", mode: "many", environments: [env("a1", ["token"]), env("a2", [])] },
    { id: "c2", name: "B", mode: "many", environments: [env("b1", ["token"]), env("b2", [])] },
  ] as unknown as EnvCollection[];
  it("updates the last selected environment that already has the variable", () => {
    expect(envForVariable(cols, ["a1", "b1", "b2"], "token")?.id).toBe("b1");
    expect(envForVariable(cols, ["a1", "b2"], "token")?.id).toBe("a1");
  });
  it("falls back to the last selected environment, or null", () => {
    expect(envForVariable(cols, ["a1", "b2"], "other")?.id).toBe("b2");
    expect(envForVariable(cols, [], "token")).toBeNull();
  });
});
