export type TokenKind = "comment" | "string" | "number" | "keyword" | "global" | "property" | "plain";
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
  comment: "text-[#6b7686] italic",
  string: "text-[#86efac]",
  number: "text-[#fbbf24]",
  keyword: "text-[#c4b5fd]",
  global: "text-[#38bdf8]",
  property: "text-[#7dd3fc]",
  plain: "",
};
