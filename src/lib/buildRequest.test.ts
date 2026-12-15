import { describe, expect, it } from "vitest";
import { buildRequest, hiddenHeaders, validateUrl } from "./buildRequest";
import { prettyJson } from "./format";
import type { ResolvedVar } from "./resolve";
import type { RequestItem } from "./types";

const vars: ResolvedVar[] = [
  { key: "baseUrl", value: "https://api.test", secret: false, from: { collection: "C", environment: "E", color: "#000" }, overrides: [] },
  { key: "token", value: "abc", secret: true, from: { collection: "C", environment: "E", color: "#000" }, overrides: [] },
];

const req = (p: Partial<RequestItem> = {}): RequestItem => ({
  id: "r",
  name: "r",
  method: "GET",
  url: "{{baseUrl}}/users",
  params: [],
  headers: [],
  body: { type: "none", content: "", fields: [] },
  auth: { type: "none" },
  ...p,
});
const kv = (key: string, value: string, enabled = true) => ({ id: key, key, value, enabled });

describe("buildRequest", () => {
  it("resolves variables in the url and does not append params again", () => {
    const r = buildRequest(req({ url: "{{baseUrl}}/users?q=1", params: [kv("q", "1")] }), vars);
    expect(r.url).toBe("https://api.test/users?q=1");
  });
  it("adds an API key to the query or to the headers", () => {
    const q = buildRequest(req({ url: "{{baseUrl}}/u?a=1#h", auth: { type: "apikey", key: "api key", value: "{{token}}", in: "query" } }), vars);
    expect(q.url).toBe("https://api.test/u?a=1&api%20key=abc#h");
    const h = buildRequest(req({ auth: { type: "apikey", key: "X-Key", value: "{{token}}", in: "header" } }), vars);
    expect(h.headers).toContainEqual({ key: "X-Key", value: "abc" });
  });
  it("builds urlencoded and multipart bodies", () => {
    const f = (key: string, value: string, kind: "text" | "file" = "text") => ({ ...kv(key, value), kind });
    const u = buildRequest(req({ method: "POST", body: { type: "urlencoded", content: "", fields: [f("a b", "{{token}}&")] } }), vars);
    expect(u.body).toBe("a%20b=abc%26");
    expect(u.headers).toContainEqual({ key: "Content-Type", value: "application/x-www-form-urlencoded" });
    const m = buildRequest(req({ method: "POST", body: { type: "form-data", content: "", fields: [f("n", "v"), f("doc", "/tmp/a.txt", "file")] } }), vars);
    expect(m.multipart).toEqual([{ name: "n", value: "v", isFile: false }, { name: "doc", value: "/tmp/a.txt", isFile: true }]);
    expect(m.headers.find((h) => h.key === "Content-Type")).toBeUndefined();
  });
  it("adds bearer and basic auth headers", () => {
    expect(buildRequest(req({ auth: { type: "bearer", token: "{{token}}" } }), vars).headers).toContainEqual({ key: "Authorization", value: "Bearer abc" });
    const basic = buildRequest(req({ auth: { type: "basic", username: "u", password: "p" } }), vars);
    expect(basic.headers).toContainEqual({ key: "Authorization", value: `Basic ${btoa("u:p")}` });
  });
  it("lets an explicit Authorization header win", () => {
    const r = buildRequest(req({ headers: [kv("authorization", "mine")], auth: { type: "bearer", token: "t" } }), vars);
    expect(r.headers.filter((h) => h.key.toLowerCase() === "authorization")).toEqual([{ key: "authorization", value: "mine" }]);
  });
  it("sets Content-Type for json bodies unless the user set one", () => {
    const body = { type: "json" as const, content: '{"a":1}', fields: [] };
    expect(buildRequest(req({ method: "POST", body }), vars).headers).toContainEqual({ key: "Content-Type", value: "application/json" });
    const own = buildRequest(req({ method: "POST", body, headers: [kv("Content-Type", "application/vnd.api+json")] }), vars);
    expect(own.headers.filter((h) => h.key.toLowerCase() === "content-type")).toHaveLength(1);
  });
  it("reports missing variables once and leaves them as typed", () => {
    const r = buildRequest(req({ url: "{{baseUrl}}/{{nope}}", headers: [kv("X", "{{nope}}")] }), vars);
    expect(r.missing).toEqual(["nope"]);
    expect(r.url).toBe("https://api.test/{{nope}}");
  });
  it("trims whitespace that comes from a variable value", () => {
    const spaced: ResolvedVar[] = [{ ...vars[0], key: "url", value: "  https://httpbin.org " }];
    expect(buildRequest(req({ url: "{{url}}/get" }), spaced).url).toBe("https://httpbin.org/get");
  });
  it("does not add http:// while the scheme is still being typed", () => {
    for (const typed of ["h", "ht", "http", "http:", "http:/", "https", "https:/", "HTTP"]) expect(buildRequest(req({ url: typed }), []).url).toBe(typed);
    // anything else that does not start like a scheme gets it
    expect(buildRequest(req({ url: "httpbin.org" }), []).url).toBe("http://httpbin.org");
    expect(buildRequest(req({ url: "hello" }), []).url).toBe("http://hello");
  });
  it("assumes http:// when there is no scheme", () => {
    expect(buildRequest(req({ url: "localhost:3000/x" }), []).url).toBe("http://localhost:3000/x");
  });
});

describe("prettyJson", () => {
  it("indents without changing big numbers", () => {
    expect(prettyJson('{"id":12345678901234567890,"a":[1,2],"e":{},"s":"x,y"}')).toBe(
      '{\n  "id": 12345678901234567890,\n  "a": [\n    1,\n    2\n  ],\n  "e": {},\n  "s": "x,y"\n}',
    );
  });
  it("returns invalid input unchanged", () => {
    expect(prettyJson("{oops")).toBe("{oops");
  });
});

describe("validateUrl", () => {
  it("accepts http and https", () => {
    expect(validateUrl("https://a.test/x", [])).toBeNull();
  });
  it("explains an invalid url and names unresolved variables", () => {
    const msg = validateUrl("{{baseUrl}}/x", ["baseUrl"]);
    expect(msg).toContain("Invalid URL");
    expect(msg).toContain("baseUrl");
  });
  it("rejects other schemes", () => {
    expect(validateUrl("ftp://a.test", [])).toContain("Unsupported scheme");
  });
});

describe("hiddenHeaders", () => {
  const names = (r: RequestItem) => hiddenHeaders(buildRequest(r, vars)).map((h) => h.key);
  it("lists transport headers for a plain GET", () => {
    expect(names(req())).toEqual(["Host", "User-Agent", "Accept"]);
    expect(hiddenHeaders(buildRequest(req(), vars))[0].value).toBe("api.test");
  });
  it("adds Content-Type, Content-Length and Authorization from the other tabs", () => {
    const r = req({ method: "POST", body: { type: "json", content: '{"a":"é"}', fields: [] }, auth: { type: "bearer", token: "t" } });
    expect(names(r)).toEqual(["Host", "User-Agent", "Accept", "Content-Type", "Content-Length", "Authorization"]);
    expect(hiddenHeaders(buildRequest(r, vars)).find((h) => h.key === "Content-Length")?.value).toBe("10");
  });
  it("leaves out a header the user typed themselves", () => {
    expect(names(req({ headers: [kv("accept", "text/html"), kv("User-Agent", "me")] }))).toEqual(["Host"]);
  });
  it("sends Content-Length: 0 for an empty POST", () => {
    expect(names(req({ method: "POST" }))).toContain("Content-Length");
  });
});
