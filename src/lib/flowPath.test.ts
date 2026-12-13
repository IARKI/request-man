import { describe, expect, it } from "vitest";
import { asText, getPath } from "./flowPath";

const data = { data: { items: [{ id: 7, tags: ["a", "b"] }], ok: true, none: null }, "odd key": 1 };

describe("getPath", () => {
  it("reads nested objects and array indexes", () => {
    expect(getPath(data, "data.items.0.id")).toBe(7);
    expect(getPath(data, "data.items[0].tags[1]")).toBe("b");
    expect(getPath(data, "$.data.ok")).toBe(true);
  });
  it("returns undefined for anything missing", () => {
    expect(getPath(data, "data.nope")).toBeUndefined();
    expect(getPath(data, "data.items.5.id")).toBeUndefined();
    expect(getPath(data, "data.items.x")).toBeUndefined();
    expect(getPath(undefined, "a")).toBeUndefined();
    expect(getPath("text", "length")).toBeUndefined();
  });
  it("keeps null as a value", () => expect(getPath(data, "data.none")).toBeNull());
  it("an empty path is the whole value", () => expect(getPath(data, "")).toBe(data));
});

describe("asText", () => {
  it("converts plainly", () => {
    expect([asText("a"), asText(1.5), asText(false), asText(null), asText(undefined), asText({ a: 1 }), asText([1])]).toEqual(["a", "1.5", "false", "null", undefined, '{"a":1}', "[1]"]);
  });
});
