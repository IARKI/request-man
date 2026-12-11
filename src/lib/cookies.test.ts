import { describe, expect, it } from "vitest";
import { contentType, countMatches, parseSetCookies } from "./cookies";

describe("cookies", () => {
  it("parses Set-Cookie headers", () => {
    const c = parseSetCookies([["Set-Cookie", "sid=abc=1; Path=/; HttpOnly"], ["x", "y"], ["set-cookie", "flag"]]);
    expect(c).toEqual([{ name: "sid", value: "abc=1", attrs: "Path=/; HttpOnly" }, { name: "flag", value: "", attrs: "" }]);
  });
  it("reads the content type without parameters", () => {
    expect(contentType([["Content-Type", "Text/HTML; charset=utf-8"]])).toBe("text/html");
    expect(contentType([])).toBe("");
  });
  it("counts matches ignoring case, without overlap", () => {
    expect(countMatches("aAaa", "aa")).toBe(2);
    expect(countMatches("abc", "")).toBe(0);
  });
});
