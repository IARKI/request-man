import { describe, expect, it } from "vitest";
import { encodePart, paramsFromUrl, parseQuery, splitUrl, urlWithParams } from "./urlParams";
import type { KeyValue } from "./types";

const kv = (key: string, value: string, enabled = true, id = key): KeyValue => ({ id, key, value, enabled });

describe("urlParams", () => {
  it("splits base, query and hash", () => {
    expect(splitUrl("http://a/b?x=1&y=2#top")).toEqual({ base: "http://a/b", query: "x=1&y=2", hash: "#top" });
    expect(splitUrl("http://a/b")).toEqual({ base: "http://a/b", query: null, hash: "" });
  });
  it("parses and decodes a query", () => {
    expect(parseQuery("a=1&b=x%20y&c&=z")).toEqual([
      { key: "a", value: "1" },
      { key: "b", value: "x y" },
      { key: "c", value: "" },
      { key: "", value: "z" },
    ]);
  });
  it("encodes but keeps {{variables}} readable", () => {
    expect(encodePart("a b {{name}}&")).toBe("a%20b%20{{name}}%26");
  });
  it("rebuilds the URL from enabled params only and keeps the hash", () => {
    expect(urlWithParams("http://a/b?old=1#h", [kv("q", "a b"), kv("off", "1", false)])).toBe("http://a/b?q=a%20b#h");
    expect(urlWithParams("http://a/b?old=1", [])).toBe("http://a/b");
  });
  it("updates enabled rows from the URL, reusing ids and keeping disabled rows", () => {
    const cur = [kv("a", "1"), kv("skip", "x", false), kv("b", "2")];
    const next = paramsFromUrl("http://h/p?a=9&c=3&d=4", cur);
    expect(next.map((p) => [p.key, p.value, p.enabled, p.id])).toEqual([
      ["a", "9", true, "a"],
      ["skip", "x", false, "skip"],
      ["c", "3", true, "b"],
      ["d", "4", true, next[3].id],
    ]);
  });
  it("drops enabled rows the URL no longer has", () => {
    expect(paramsFromUrl("http://h/p", [kv("a", "1"), kv("z", "2", false)]).map((p) => p.key)).toEqual(["z"]);
  });
});

import { migrateParams } from "./normalize";
describe("migrateParams", () => {
  it("folds old separate params into the url, once", () => {
    const once = migrateParams("http://a/b?x=1", [kv("q", "2"), kv("off", "3", false)]).url;
    expect(once).toBe("http://a/b?x=1&q=2");
    expect(migrateParams(once, [kv("x", "1"), kv("q", "2"), kv("off", "3", false)]).url).toBe(once);
  });
  it("leaves an already-synced url alone, even with unusual encoding", () => {
    expect(migrateParams("http://a/b?x=a%20b", [kv("x", "a b")]).url).toBe("http://a/b?x=a%20b");
  });
});
