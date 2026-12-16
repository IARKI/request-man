/** A formatting problem in a request body. `offset` points into the text as typed; line and column start at 1. */
export interface BodyProblem {
  message: string;
  offset: number;
  line: number;
  column: number;
}

class Fail extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
  }
}

// Written by hand because JSON.parse reports no position in some webviews, and XML needs a DOM to parse.

/** Throws at the first place where `src` stops being JSON. */
function checkJson(src: string): void {
  let i = 0;
  const fail = (message: string, at = i): never => {
    throw new Fail(message, at);
  };
  const space = () => {
    while (i < src.length && " \t\r\n".includes(src[i])) i++;
  };
  const string = () => {
    const start = i++;
    while (i < src.length && src[i] !== '"') {
      if (src[i] === "\n") fail("This string is missing its closing quote", start);
      if (src[i] < " ") fail("Tabs and other control characters must be escaped inside a string");
      if (src[i] === "\\") {
        if (!/^\\(["\\/bfnrt]|u[0-9a-fA-F]{4})/.test(src.slice(i, i + 6))) fail("Invalid escape in string");
        i++;
      }
      i++;
    }
    if (i >= src.length) fail("This string is missing its closing quote", start);
    i++;
  };
  const value = (): void => {
    space();
    const c = src[i];
    if (c === '"') return string();
    if (c === "{" || c === "[") return list(c === "{" ? "}" : "]");
    const m = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;
    m.lastIndex = i;
    if (m.test(src)) {
      i = m.lastIndex;
      return;
    }
    if (c === undefined) fail("The JSON ends too early: a value is missing");
    if (c === "'") fail("Strings need double quotes");
    fail("Expected a value");
  };
  const list = (close: "}" | "]") => {
    const open = i++;
    space();
    if (src[i] === close) {
      i++;
      return;
    }
    for (;;) {
      if (close === "}") {
        space();
        if (src[i] !== '"') fail(i >= src.length ? `This "{" is never closed` : "Expected a key in double quotes", i >= src.length ? open : i);
        string();
        space();
        if (src[i] !== ":") fail('Expected ":" after the key');
        i++;
      }
      value();
      const end = i; // where a missing comma belongs: right after the value, not on the next line
      space();
      if (src[i] === close) {
        i++;
        return;
      }
      if (i >= src.length) fail(`This "${close === "}" ? "{" : "["}" is never closed`, open);
      if (src[i] !== ",") fail(`Expected "," or "${close}"`, end);
      const comma = i++;
      space();
      if (src[i] === close) fail("Remove the trailing comma", comma);
    }
  };
  value();
  space();
  if (i < src.length) fail("Unexpected text after the end of the JSON");
}

const NAME = /[A-Za-z_À-￿][\w.\-:·À-￿]*/y;
const ENTITY = /&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/y;

/** Throws at the first place where `src` stops being well-formed XML. */
function checkXml(src: string): void {
  let i = 0;
  let roots = 0;
  const open: { name: string; at: number }[] = [];
  const fail = (message: string, at = i): never => {
    throw new Fail(message, at);
  };
  const match = (re: RegExp) => {
    re.lastIndex = i;
    const m = re.exec(src);
    if (m) i = re.lastIndex;
    return m?.[0];
  };
  const skip = (end: string, what: string) => {
    const j = src.indexOf(end, i + 2);
    if (j < 0) fail(`This ${what} is never closed`);
    i = j + end.length;
  };
  const entities = (from: number, to: number) => {
    for (let at = src.indexOf("&", from); at >= 0 && at < to; at = src.indexOf("&", at + 1)) {
      ENTITY.lastIndex = at;
      if (!ENTITY.test(src)) fail('Write "&" as &amp;', at);
    }
  };
  while (i < src.length) {
    if (src[i] !== "<") {
      let j = src.indexOf("<", i);
      if (j < 0) j = src.length;
      const text = src.slice(i, j);
      if (!open.length && text.trim()) fail("Text is not allowed outside the root element", i + text.search(/\S/));
      entities(i, j);
      i = j;
    } else if (src.startsWith("<!--", i)) skip("-->", "comment");
    else if (src.startsWith("<![CDATA[", i)) skip("]]>", "CDATA section");
    else if (src.startsWith("<?", i)) skip("?>", "declaration");
    else if (src.startsWith("<!", i)) skip(">", "declaration");
    else {
      const start = i;
      const closing = src[i + 1] === "/";
      i += closing ? 2 : 1;
      const name = match(NAME) ?? fail('Expected a tag name after "<" (write a literal "<" as &lt;)', start);
      if (closing) {
        match(/\s*/y);
        if (src[i] !== ">") fail(`Expected ">" to end </${name}>`);
        i++;
        const last = open.pop() ?? fail(`</${name}> has no opening tag`, start);
        if (last.name !== name) fail(`Expected </${last.name}> but found </${name}>`, start);
        continue;
      }
      if (!open.length && roots++) fail("XML can have only one root element", start);
      const seen = new Set<string>();
      for (;;) {
        const gap = match(/\s*/y);
        if (src[i] === ">") {
          i++;
          open.push({ name, at: start });
          break;
        }
        if (src.startsWith("/>", i)) {
          i += 2;
          break;
        }
        if (i >= src.length || src[i] === "<") fail(`The <${name}> tag is missing ">"`, start);
        const at = i;
        if (!gap) fail("Expected a space before the attribute");
        const attr = match(NAME) ?? fail(`Unexpected character in <${name}>`);
        if (seen.has(attr)) fail(`Attribute "${attr}" appears twice`, at);
        seen.add(attr);
        if (!match(/\s*=\s*/y)) fail(`Attribute "${attr}" needs a value: ${attr}="…"`, at);
        const from = i;
        if (!match(/"[^"<]*"|'[^'<]*'/y)) fail(`The value of "${attr}" must be in quotes`);
        entities(from, i);
      }
    }
  }
  const left = open.pop();
  if (left) fail(`<${left.name}> is never closed`, left.at);
  if (!roots) fail("There is no root element", 0);
}

/**
 * Check a JSON or XML body as it will be sent: `fill` supplies the text of each {{variable}}.
 * The position returned is in `content` itself; an error inside a filled value points at its variable.
 */
export function checkBody(content: string, language: "json" | "xml", fill: (variable: string) => string): BodyProblem | null {
  if (!content.trim()) return null;
  let out = "";
  let last = 0;
  const spans: { start: number; end: number; from: number; length: number }[] = [];
  for (const m of content.matchAll(/\{\{\s*\$?[\w.-]+\s*\}\}/g)) {
    out += content.slice(last, m.index);
    const value = fill(m[0]);
    spans.push({ start: out.length, end: out.length + value.length, from: m.index, length: m[0].length });
    out += value;
    last = m.index + m[0].length;
  }
  out += content.slice(last);

  try {
    (language === "json" ? checkJson : checkXml)(out);
    return null;
  } catch (e) {
    if (!(e instanceof Fail)) return null; // e.g. nesting too deep to check: don't claim it is wrong
    let { offset, message } = e;
    let shift = 0;
    for (const s of spans) {
      if (e.offset < s.start) break;
      if (e.offset < s.end) {
        const variable = content.slice(s.from, s.from + s.length);
        // An unknown variable is left as typed.
        if (out.slice(s.start, s.end) === variable) message = `${variable} is not defined, so it is sent as typed`;
        offset = s.from;
        shift = 0;
        break;
      }
      shift = s.from + s.length - s.end;
      offset = e.offset + shift;
    }
    const before = content.slice(0, offset).split("\n");
    return { message, offset, line: before.length, column: before[before.length - 1].length + 1 };
  }
}
