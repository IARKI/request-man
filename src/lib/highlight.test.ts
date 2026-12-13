import { describe, expect, it } from "vitest";
import { tokenize } from "./highlight";

const kinds = (s: string) => tokenize(s).filter((t) => t.kind !== "plain").map((t) => [t.kind, t.text]);

describe("tokenize", () => {
  it("covers the whole input", () => {
    const src = 'const a = rm.env.get("x") + 1.5; // done\n/* b */ `t ${a}`';
    expect(tokenize(src).map((t) => t.text).join("")).toBe(src);
  });
  it("colours keywords, globals, properties, strings, numbers and comments", () => {
    expect(kinds('if (rm.ok) rm.log("a", 42); // c')).toEqual([
      ["keyword", "if"], ["global", "rm"], ["property", "ok"], ["global", "rm"], ["property", "log"], ["string", '"a"'], ["number", "42"], ["comment", "// c"],
    ]);
  });
  it("handles escapes, unterminated strings and block comments", () => {
    expect(kinds('"a\\"b"')).toEqual([["string", '"a\\"b"']]);
    expect(kinds("'open\nlet")).toEqual([["string", "'open"], ["keyword", "let"]]);
    expect(kinds("/* never closed")).toEqual([["comment", "/* never closed"]]);
  });
  it("does not treat words inside strings as code", () => {
    expect(kinds('"const rm"')).toEqual([["string", '"const rm"']]);
  });
});
