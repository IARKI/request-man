import { describe, expect, it } from "vitest";
import { prettyHtml } from "./formatHtml";
import { tokenizeCode } from "./highlight";
import { detectFormat, formatBody } from "./responseFormat";

describe("detectFormat", () => {
  it("trusts a specific Content-Type", () => {
    expect(detectFormat("application/problem+json", "oops")).toBe("json");
    expect(detectFormat("text/html", "<p>x")).toBe("html");
    expect(detectFormat("application/xhtml+xml", "<html/>")).toBe("html");
    expect(detectFormat("application/soap+xml", "<a/>")).toBe("xml");
    expect(detectFormat("application/x-yaml", "a: 1")).toBe("yaml");
  });
  it("reads the body when the type says little", () => {
    expect(detectFormat("text/html", '{"a":1}')).toBe("json");
    expect(detectFormat("", "<!DOCTYPE html><html></html>")).toBe("html");
    expect(detectFormat("text/plain", '<?xml version="1.0"?><a/>')).toBe("xml");
    expect(detectFormat("", "name: x\nitems:\n  - a: 1\n")).toBe("yaml");
    expect(detectFormat("text/plain", "Note: this is just a sentence.")).toBe("text");
    expect(detectFormat("", "")).toBe("text");
  });
});

describe("formatting a response", () => {
  it("indents HTML, keeps scripts as they are and copes with sloppy markup", () => {
    const src = '<!DOCTYPE html><html><head><meta charset=utf-8><title>T</title><script>if (a<b) {\n  go();\n}</script></head><body><ul><li>one<li>two</ul><p></p></body></html>';
    expect(prettyHtml(src)).toBe(
      "<!DOCTYPE html>\n<html>\n  <head>\n    <meta charset=utf-8>\n    <title>T</title>\n    <script>if (a<b) {\n  go();\n}</script>\n  </head>\n  <body>\n    <ul>\n      <li>\n        one\n      <li>\n        two\n    </ul>\n    <p></p>\n  </body>\n</html>",
    );
  });
  it("leaves YAML and plain text as sent", () => {
    for (const f of ["yaml", "text"] as const) expect(formatBody("a:\n    - b", f)).toBe("a:\n    - b");
  });
  it("colours without losing any text", () => {
    const yaml = '---\na: 1\n# note\nb: "x: #y"\nc: [true, ~, 2.5]\nd: |\n  free: text\n- e: http://x.y/#z\n';
    const html = '<a href=/x class="y">t</a><style>a{b:c}</style><script>const a = "<b>";</script>';
    expect(tokenizeCode(yaml, "yaml").map((t) => t.text).join("")).toBe(yaml);
    expect(tokenizeCode(html, "html").map((t) => t.text).join("")).toBe(html);
    const kinds = tokenizeCode(yaml, "yaml").filter((t) => t.kind !== "plain").map((t) => `${t.kind}:${t.text}`);
    expect(kinds).toEqual(["property:a", "number:1", "comment:# note", "property:b", 'string:"x: #y"', "property:c", "keyword:true", "keyword:~", "number:2.5", "property:d", "string:  free: text", "property:e"]);
  });
});
