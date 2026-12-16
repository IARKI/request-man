export type TokenKind = "comment" | "string" | "number" | "keyword" | "global" | "property" | "tag" | "attribute" | "variable" | "plain";
export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "break", "continue", "switch", "case", "default", "try", "catch", "finally",
  "throw", "new", "typeof", "instanceof", "in", "of", "async", "await", "class", "extends", "true", "false", "null", "undefined", "this", "delete",
]);
const GLOBALS = new Set(["rm", "console", "JSON", "Math", "Date", "Object", "Array", "String", "Number", "Boolean", "parseInt", "parseFloat", "isNaN"]);

/** A small JavaScript tokenizer for colouring only. It never rejects input and always covers all of it. */
export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === "plain") last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const two = src.slice(i, i + 2);
    if (two === "//") {
      let j = src.indexOf("\n", i);
      if (j < 0) j = src.length;
      push("comment", src.slice(i, j));
      i = j;
    } else if (two === "/*") {
      let j = src.indexOf("*/", i + 2);
      j = j < 0 ? src.length : j + 2;
      push("comment", src.slice(i, j));
      i = j;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c && (c === "`" || src[j] !== "\n")) j += src[j] === "\\" ? 2 : 1;
      if (src[j] === c) j += 1;
      j = Math.min(src.length, j);
      push("string", src.slice(i, j));
      i = j;
    } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^(0[xX][0-9a-fA-F]+|\d*\.?\d+(?:[eE][+-]?\d+)?)/.exec(src.slice(i));
      const len = m ? m[0].length : 1;
      push("number", src.slice(i, i + len));
      i += len;
    } else if (/[A-Za-z_$]/.test(c)) {
      const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i))!;
      const word = m[0];
      const prev = src.slice(0, i).replace(/\s+$/, "").slice(-1);
      const kind: TokenKind = prev === "." ? "property" : KEYWORDS.has(word) ? "keyword" : GLOBALS.has(word) ? "global" : "plain";
      push(kind, word);
      i += word.length;
    } else {
      push("plain", c);
      i += 1;
    }
  }
  return out;
}

export const TOKEN_CLASS: Record<TokenKind, string> = {
  comment: "text-syn-comment italic",
  string: "text-syn-string",
  number: "text-syn-number",
  keyword: "text-syn-keyword",
  global: "text-syn-global",
  property: "text-syn-property",
  tag: "text-syn-global",
  attribute: "text-syn-keyword",
  variable: "text-info",
  plain: "",
};

/** Splits text into tokens: each match of `re` goes through `map`, everything between matches stays plain. */
function scan(src: string, re: RegExp, map: (m: RegExpMatchArray) => Token[]): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of src.matchAll(re)) {
    if (m.index > last) out.push({ kind: "plain", text: src.slice(last, m.index) });
    out.push(...map(m));
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ kind: "plain", text: src.slice(last) });
  return out;
}

const JSON_TOKEN = /(\{\{\s*\$?[\w.-]+\s*\}\})|("(?:\\.|[^"\\\n])*"?)(?=(\s*:)?)|(\b(?:true|false|null)\b)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

const tokenizeJson = (src: string) =>
  scan(src, JSON_TOKEN, (m) => [{ kind: m[1] ? "plain" : m[2] ? (m[3] !== undefined ? "property" : "string") : m[4] ? "keyword" : "number", text: m[0] }]);

const XML_TOKEN = /(<!--[\s\S]*?(?:-->|$))|(<!\[CDATA\[[\s\S]*?(?:\]\]>|$))|<[/?!]?[A-Za-z_][\w:.-]*(?:"[^"]*"|'[^']*'|[^<>"'])*>?/g;
const XML_INSIDE = /(^<[/?!]?[A-Za-z_][\w:.-]*|[/?]?>$)|("[^"]*"|'[^']*')|([A-Za-z_][\w:.-]*)/g;

const tokenizeXml = (src: string) =>
  scan(src, XML_TOKEN, (m) => {
    if (m[1]) return [{ kind: "comment", text: m[0] }];
    if (m[2]) return [{ kind: "string", text: m[0] }];
    return scan(m[0], XML_INSIDE, (p) => [{ kind: p[1] ? "tag" : p[2] ? "string" : "attribute", text: p[0] }]);
  });

const VARIABLE = /\{\{\s*\$?[\w.-]+\s*\}\}/g;

/** Colouring for a request body. {{variables}} become their own tokens, also inside strings and tags. */
export function tokenizeBody(src: string, language: "json" | "xml" | "text"): Token[] {
  const tokens: Token[] = language === "json" ? tokenizeJson(src) : language === "xml" ? tokenizeXml(src) : [{ kind: "plain", text: src }];
  return tokens.flatMap((t) => scan(t.text, VARIABLE, (m) => [{ kind: "variable", text: m[0] }]).map((part) => (part.kind === "plain" ? { kind: t.kind, text: part.text } : part)));
}
