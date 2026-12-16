import { describe, expect, it } from "vitest";
import { typingEdit } from "./typing";

/** "|" marks the caret, or both ends of a selection. A key that is left alone is typed as usual. */
function press(text: string, keys: string | string[], language: "json" | "xml" | "text" = "json") {
  let value = text.replace(/\|/g, "");
  let start = text.indexOf("|");
  let end = text.lastIndexOf("|") === start ? start : text.lastIndexOf("|") - 1;
  for (const key of typeof keys === "string" ? [...keys] : keys) {
    const plain = key === "Enter" ? "\n" : key;
    const e = typingEdit(value, start, end, key, language) ?? {
      from: key === "Backspace" ? start - 1 : start,
      to: end,
      insert: key === "Backspace" ? "" : plain,
      start: key === "Backspace" ? start - 1 : start + plain.length,
      end: key === "Backspace" ? start - 1 : start + plain.length,
    };
    value = value.slice(0, e.from) + e.insert + value.slice(e.to);
    ({ start, end } = e);
  }
  return start === end ? `${value.slice(0, start)}|${value.slice(start)}` : `${value.slice(0, start)}|${value.slice(start, end)}|${value.slice(end)}`;
}

describe("typingEdit", () => {
  it("closes brackets and quotes and steps over them", () => {
    expect(press("|", "{")).toBe("{|}");
    expect(press("|", '{"a": [1]}')).toBe('{"a": [1]}|');
    expect(press('{"a": "|"}', '"')).toBe('{"a": ""|}');
  });
  it("leaves brackets alone inside strings and before other text", () => {
    expect(press('"|"', "{[")).toBe('"{[|"');
    expect(press("|1", "[")).toBe("[|1");
    expect(press('"say \\|"', '"')).toBe('"say \\"|"');
  });
  it("closes {{variables}}, inside strings and outside", () => {
    expect(press('"|"', "{{id}}")).toBe('"{{id}}|"');
    expect(press("|", "{{id}}")).toBe("{{id}}|");
    expect(press("a |", "{{x", "text")).toBe("a {{x|}}");
  });
  it("opens a new indented line between brackets", () => {
    expect(press("|", ["{", "Enter"])).toBe("{\n  |\n}");
    expect(press('{\n  "a": [|]\n}', ["Enter"])).toBe('{\n  "a": [\n    |\n  ]\n}');
  });
  it("adds a missing closing bracket on its own line", () => {
    expect(press('{"a": {|', ["Enter"])).toBe('{"a": {\n  |\n}');
    expect(press('{|\n  "a": 1\n}', ["Enter"])).toBe('{\n  |\n  "a": 1\n}');
  });
  it("keeps indentation, indents with Tab and outdents a closer", () => {
    expect(press('{\n  "a": 1,|\n}', ["Enter"])).toBe('{\n  "a": 1,\n  |\n}');
    expect(press("|", ["Tab"])).toBe("  |");
    expect(press("[\n  1\n  |", "]")).toBe("[\n  1\n]|");
  });
  it("wraps a selection and deletes empty pairs", () => {
    expect(press("|abc|", '"')).toBe('"|abc|"');
    expect(press("{|}", ["Backspace"])).toBe("|");
  });
  it("closes XML tags, but not self-closing ones or declarations", () => {
    expect(press("|", "<a>", "xml")).toBe("<a>|</a>");
    expect(press('<a x="1"|', ">", "xml")).toBe('<a x="1">|</a>');
    expect(press("<br/|", ">", "xml")).toBe("<br/>|");
    expect(press("<?xml?|", ">", "xml")).toBe("<?xml?>|");
    expect(press("<a|</a>", ">", "xml")).toBe("<a>|</a>");
    expect(press("<a |", 'id="1"', "xml")).toBe('<a id="1"|');
  });
  it("indents XML between and after tags", () => {
    expect(press("<a>|</a>", ["Enter"], "xml")).toBe("<a>\n  |\n</a>");
    expect(press("<a>|", ["Enter"], "xml")).toBe("<a>\n  |");
  });
});
