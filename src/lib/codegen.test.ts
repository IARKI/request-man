import { describe, expect, it } from "vitest";
import type { BuiltRequest } from "./buildRequest";
import { generate, LANGS } from "./codegen";

const post: BuiltRequest = {
  method: "POST",
  url: "https://api.test/users?x=1",
  headers: [{ key: "Content-Type", value: "application/json" }, { key: "X-Q", value: 'he said "hi"' }],
  body: '{"a":"it\'s"}',
  missing: [],
  auto: [],
};
const get: BuiltRequest = { method: "GET", url: "https://api.test/", headers: [], missing: [], auto: [] };
const form: BuiltRequest = { ...get, method: "POST", multipart: [{ name: "n", value: "v", isFile: false }, { name: "doc", value: "/tmp/a.txt", isFile: true }] };

describe("codegen", () => {
  it("every language handles GET, JSON body and multipart without throwing", () => {
    for (const l of LANGS) for (const r of [get, post, form]) expect(l.gen(r)).toContain("api.test");
  });
  it("cURL quotes safely", () => {
    expect(generate("curl", post)).toContain(`--data '{"a":"it'\\''s"}'`);
  });
  it("Unirest uses the method helper and escapes quotes", () => {
    const c = generate("java-unirest", post);
    expect(c).toContain('Unirest.post("https://api.test/users?x=1")');
    expect(c).toContain('.header("X-Q", "he said \\"hi\\"")');
    expect(generate("java-unirest", { ...get, method: "TRACE" })).toContain('Unirest.request("TRACE", ');
  });
  it("multipart files become file parts", () => {
    expect(generate("java-unirest", form)).toContain('.field("doc", new File("/tmp/a.txt"))');
    expect(generate("python", form)).toContain('open("/tmp/a.txt", "rb")');
    expect(generate("php", form)).toContain("new CURLFile('/tmp/a.txt')");
    expect(generate("curl", form)).toContain("--form 'doc=@/tmp/a.txt'");
  });
  it("Python and PHP escape their own quote characters", () => {
    expect(generate("php", post)).toContain("it\\'s");
    expect(generate("python", post)).toContain('"he said \\"hi\\""');
  });
  it("falls back to cURL for an unknown language", () => {
    expect(generate("nope", get)).toMatch(/^curl /);
  });
});
