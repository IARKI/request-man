import { describe, expect, it } from "vitest";
import { tokenize, tokenizeBody } from "./highlight";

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

describe("tokenizeBody", () => {
  const of = (src: string, lang: "json" | "xml" | "text") => tokenizeBody(src, lang).filter((t) => t.kind !== "plain").map((t) => [t.kind, t.text]);
  const joined = (src: string, lang: "json" | "xml" | "text") => tokenizeBody(src, lang).map((t) => t.text).join("");

  it("colours JSON keys, values and variables", () => {
    const src = '{"a": "hi {{name}}", "n": -1.5e3, "b": true, "v": {{id}}}';
    expect(joined(src, "json")).toBe(src);
    expect(of(src, "json")).toEqual([
      ["property", '"a"'], ["string", '"hi '], ["variable", "{{name}}"], ["string", '"'], ["property", '"n"'], ["number", "-1.5e3"],
      ["property", '"b"'], ["keyword", "true"], ["property", '"v"'], ["variable", "{{id}}"],
    ]);
  });
  it("colours XML tags, attributes, values and comments", () => {
    const src = '<?xml version="1.0"?>\n<!-- <x> -->\n<a:b id=\'{{id}}\' >1 < 2</a:b><br/>';
    expect(joined(src, "xml")).toBe(src);
    expect(of(src, "xml")).toEqual([
      ["tag", "<?xml"], ["attribute", "version"], ["string", '"1.0"'], ["tag", "?>"], ["comment", "<!-- <x> -->"],
      ["tag", "<a:b"], ["attribute", "id"], ["string", "'"], ["variable", "{{id}}"], ["string", "'"], ["tag", ">"],
      ["tag", "</a:b"], ["tag", ">"], ["tag", "<br"], ["tag", "/>"],
    ]);
  });
  it("keeps unfinished input intact and only marks variables in plain text", () => {
    for (const src of ['{"a": "open', "<a b=\"", "<!-- open", "<![CDATA[x"]) {
      expect(joined(src, "json")).toBe(src);
      expect(joined(src, "xml")).toBe(src);
    }
    expect(of('"x" 1 {{y}}', "text")).toEqual([["variable", "{{y}}"]]);
  });
});
