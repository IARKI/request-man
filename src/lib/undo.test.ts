import { describe, expect, it } from "vitest";
import { record, redo, undo } from "./undo";

/** Types `text` one character at a time on top of `start`, 50 ms apart. */
function type(key: string, start: string, text: string, from = 0) {
  let value = start;
  [...text].forEach((c, i) => record(key, (value += c), value.length, from + i * 50));
  return value;
}

describe("undo history", () => {
  it("takes back a word at a time, and redoes it", () => {
    record("a", "", 0, 0);
    type("a", "", "ab cd", 1000);
    expect(undo("a")?.value).toBe("ab");
    expect(undo("a")?.value).toBe("");
    expect(undo("a")).toBeNull();
    expect(redo("a")?.value).toBe("ab");
    expect(redo("a")?.value).toBe("ab cd");
    expect(redo("a")).toBeNull();
  });
  it("keeps a large change, such as Prettify, as its own step", () => {
    record("b", '{"a":1}', 7, 0);
    record("b", '{\n  "a": 1\n}', 0, 10);
    expect(undo("b")).toEqual({ value: '{"a":1}', caret: 7 });
  });
  it("splits on a pause and when typing turns into deleting", () => {
    record("c", "", 0, 0);
    type("c", "", "ab", 1000);
    type("c", "ab", "c", 5000);
    record("c", "ab", 2, 5050);
    expect(undo("c")?.value).toBe("abc");
    expect(undo("c")?.value).toBe("ab");
    expect(undo("c")?.value).toBe("");
  });
  it("forgets redo after a new edit, and keeps tabs apart", () => {
    record("d", "one", 3, 0);
    record("d", "one two", 7, 10);
    record("e", "other", 5, 0);
    undo("d");
    record("d", "one three", 9, 20);
    expect(redo("d")).toBeNull();
    expect(undo("e")).toBeNull();
  });
});
