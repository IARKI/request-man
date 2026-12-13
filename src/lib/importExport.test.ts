import { describe, expect, it } from "vitest";
import { fromPostman, fromRequestMan, isRequestManFormat, parseCurl, parseImport, shellWords, toCurl, toPostman, toRequestMan } from "./importExport";

describe("shellWords", () => {
  it("handles quotes, escapes and line continuations", () => {
    expect(shellWords(`curl -H "A: b c" 'it'\\''s' x\\\n y $'a\\nb'`)).toEqual(["curl", "-H", "A: b c", "it's", "x", "y", "a\nb"]);
  });
});

describe("parseCurl", () => {
  it("reads method, url, headers, json body and basic auth", () => {
    const r = parseCurl(`curl -X PUT 'https://api.test/users/1?x=1' -H 'Content-Type: application/json' -H "X-A: 1" -d '{"a":1}' -u bob:pw`);
    expect(r.method).toBe("PUT");
    expect(r.url).toBe("https://api.test/users/1?x=1");
    expect(r.params.map((p) => [p.key, p.value])).toEqual([["x", "1"]]);
    expect(r.headers.map((h) => h.key)).toEqual(["X-A"]); // Content-Type is implied by the JSON body
    expect(r.body).toMatchObject({ type: "json", content: '{"a":1}' });
    expect(r.auth).toEqual({ type: "basic", username: "bob", password: "pw" });
  });
  it("defaults to POST with data, GET without, and reads form fields", () => {
    expect(parseCurl("curl https://a.test").method).toBe("GET");
    expect(parseCurl("curl https://a.test -d x=1").method).toBe("POST");
    const f = parseCurl("curl https://a.test -F a=1 -F doc=@/tmp/f.txt");
    expect(f.body.type).toBe("form-data");
    expect(f.body.fields.map((x) => [x.key, x.kind, x.value])).toEqual([["a", "text", "1"], ["doc", "file", "/tmp/f.txt"]]);
  });
  it("turns urlencoded data into rows", () => {
    const r = parseCurl("curl https://a.test -H 'Content-Type: application/x-www-form-urlencoded' -d 'a=1&b=2'");
    expect(r.body.type).toBe("urlencoded");
    expect(r.body.fields.map((x) => x.key)).toEqual(["a", "b"]);
  });
  it("explains what is wrong", () => {
    expect(() => parseCurl("wget x")).toThrow(/curl/);
    expect(() => parseCurl("curl -X GET")).toThrow(/No URL/);
  });
  it("round-trips through toCurl", () => {
    const a = parseCurl(`curl -X POST https://a.test/p -H 'X-A: 1' -d '{"q":"it'"'"'s"}'`);
    const b = parseCurl(toCurl(a));
    expect([b.method, b.url, b.body.content]).toEqual([a.method, a.url, a.body.content]);
  });
});

describe("Postman", () => {
  const col = {
    info: { name: "API" },
    variable: [{ key: "base", value: "https://x.test" }],
    item: [
      { name: "Users", item: [{ name: "List", request: { method: "GET", url: { raw: "{{base}}/u?a=1" }, header: [{ key: "K", value: "v", disabled: true }], auth: { type: "bearer", bearer: [{ key: "token", value: "{{t}}" }] } } }] },
      { name: "Create", request: { method: "POST", url: "{{base}}/u", body: { mode: "raw", raw: "{}", options: { raw: { language: "json" } } } } },
    ],
  };
  it("imports folders, requests, variables, auth and bodies", () => {
    const f = fromPostman(col);
    expect(f.name).toBe("API");
    expect(f.variables).toEqual([{ key: "base", value: "https://x.test", secret: false }]);
    const list = f.folders[0].requests[0];
    expect(list.url).toBe("{{base}}/u?a=1");
    expect(list.params.map((p) => p.key)).toEqual(["a"]);
    expect(list.headers[0].enabled).toBe(false);
    expect(list.auth).toEqual({ type: "bearer", token: "{{t}}" });
    expect(f.requests[0].body).toMatchObject({ type: "json", content: "{}" });
  });
  it("round-trips through export", () => {
    const f = fromPostman(col);
    const again = fromPostman(toPostman(f));
    expect(again.folders[0].requests[0].url).toBe(f.folders[0].requests[0].url);
    expect(again.requests[0].method).toBe("POST");
    expect(again.variables).toEqual(f.variables);
  });
  it("rejects things that are not collections", () => {
    expect(() => fromPostman({ foo: 1 })).toThrow(/Postman/);
    expect(() => parseImport("{oops")).toThrow(/parsed/);
    expect(() => parseImport("   ")).toThrow(/Nothing/);
  });
});

describe("RequestMan format", () => {
  const folder = fromPostman({
    info: { name: "API" },
    variable: [{ key: "base", value: "https://x.test" }],
    item: [{ name: "Create", request: { method: "POST", url: { raw: "{{base}}/u?a=1" }, header: [{ key: "K", value: "v", disabled: true }], body: { mode: "raw", raw: "{}", options: { raw: { language: "json" } } } } }],
  });
  folder.variables = [{ key: "base", value: "https://x.test", secret: false }, { key: "apiKey", value: "s3cret", secret: true }];
  folder.requests[0].auth = { type: "oauth2", tokenUrl: "t", clientId: "c", clientSecret: "", scope: "x", accessToken: "" };
  folder.requests[0].body = { type: "form-data", content: "", fields: [{ id: "1", key: "doc", value: "/a.txt", enabled: true, kind: "file" }, { id: "2", key: "n", value: "v", enabled: false, kind: "text" }] };

  it("round-trips pre-request and post-response scripts", () => {
    const f = structuredClone(folder);
    f.requests[0].preScript = 'rm.variables.set("a", "1");\nrm.log("hi");';
    f.requests[0].postScript = "rm.env.set('t', rm.response.json().t);";
    const back = fromRequestMan(JSON.parse(JSON.stringify(toRequestMan(f))));
    expect(back.requests[0].preScript).toBe('rm.variables.set("a", "1");\nrm.log("hi");');
    expect(back.requests[0].postScript).toBe("rm.env.set('t', rm.response.json().t);");
    expect(toRequestMan(folder)).not.toHaveProperty("item.0.event");
  });

  it("labels itself and never exports secret values", () => {
    const out = toRequestMan(folder) as { info: { schema: string }; variable: { key: string; value: string; type: string }[] };
    expect(isRequestManFormat(out)).toBe(true);
    expect(out.variable).toEqual([{ key: "base", value: "https://x.test", type: "default" }, { key: "apiKey", value: "", type: "secret" }]);
    expect(JSON.stringify(toRequestMan(folder))).not.toContain("s3cret");
    expect(JSON.stringify(toPostman(folder))).not.toContain("s3cret");
  });
  it("round-trips everything RequestMan supports", () => {
    const back = fromRequestMan(JSON.parse(JSON.stringify(toRequestMan(folder))));
    const r = back.requests[0];
    expect(r.auth).toEqual(folder.requests[0].auth);
    expect(r.body.type).toBe("form-data");
    expect(r.body.fields.map((f) => [f.key, f.kind, f.enabled])).toEqual([["doc", "file", true], ["n", "text", false]]);
    expect(r.params.map((p) => p.key)).toEqual(["a"]);
    expect(back.variables?.[1]).toEqual({ key: "apiKey", value: "", secret: true });
  });
  it("is picked automatically on import", () => {
    expect(parseImport(JSON.stringify(toRequestMan(folder)))).toMatchObject({ kind: "collection" });
    expect(() => fromRequestMan({ info: { name: "x" }, item: [] })).toThrow(/RequestMan/);
  });
});
