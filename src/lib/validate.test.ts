import { describe, expect, it } from "vitest";
import { checkBody } from "./validate";

const vars: Record<string, string> = { "{{id}}": "12345", "{{name}}": "Ann", "{{multi}}": '{\n"a": 1\n}' };
const fill = (v: string) => vars[v] ?? v;
const json = (s: string) => checkBody(s, "json", fill);
const xml = (s: string) => checkBody(s, "xml", fill);
const at = (p: ReturnType<typeof json>) => p && [p.line, p.column];

describe("checkBody JSON", () => {
  it("accepts valid bodies, also with variables", () => {
    for (const s of ["", "1", "[]", '{"a":[1,-2.5e3,true,null,"\\u00e9\\n"],"b":{}}', '{"id": {{id}}, "n": "{{name}}", "x": {{multi}}}']) expect(json(s)).toBeNull();
  });
  it("agrees with JSON.parse on broken input", () => {
    for (const s of ["{", "[1,]", '{"a":01}', "{a:1}", "'x'", '"\\x"', '"a', "[1 2]", "{} {}", "tru", '{"a" 1}', "1.", '"\t"']) {
      expect(() => JSON.parse(s)).toThrow();
      expect(json(s), s).not.toBeNull();
    }
  });
  it("points at the problem", () => {
    expect(at(json('{\n  "a": 1\n  "b": 2\n}'))).toEqual([2, 9]);
    expect(json('{\n  "a": 1,\n}')).toMatchObject({ message: "Remove the trailing comma", line: 2, column: 9 });
    expect(json('{"a": [1,\n2')?.message).toBe('This "[" is never closed');
  });
  it("keeps positions in the typed text when variables change its length", () => {
    expect(at(json('[{{id}}, {{multi}} x]'))).toEqual([1, 19]);
    expect(json('{"a": {{nope}}}')).toMatchObject({ message: "{{nope}} is not defined, so it is sent as typed", column: 7 });
  });
});

describe("checkBody XML", () => {
  it("accepts well-formed documents", () => {
    for (const s of ['<?xml version="1.0"?>\n<!-- c --><a x="1" y=\'&amp;\'><b/><![CDATA[<&]]>{{name}}</a>\n', "<ns:a-b.c>é &#38; 1 > 0</ns:a-b.c>"]) expect(xml(s), s).toBeNull();
  });
  it("reports the usual mistakes", () => {
    const message = (s: string) => xml(s)?.message;
    expect(message("<a><b></a>")).toBe("Expected </b> but found </a>");
    expect(message("<a>")).toBe("<a> is never closed");
    expect(message("</a>")).toBe("</a> has no opening tag");
    expect(message("<a/><b/>")).toBe("XML can have only one root element");
    expect(message("<a x=1/>")).toBe('The value of "x" must be in quotes');
    expect(message('<a x="1" x="2"/>')).toBe('Attribute "x" appears twice');
    expect(message("<a>Tom & Jerry</a>")).toBe('Write "&" as &amp;');
    expect(message("<a><!-- </a>")).toBe("This comment is never closed");
    expect(message("hello")).toBe("Text is not allowed outside the root element");
    expect(at(xml("<a>\n  <b>x</c>\n</a>"))).toEqual([2, 7]);
  });
});
