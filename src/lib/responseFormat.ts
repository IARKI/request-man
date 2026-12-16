import { isValidJson, prettyJson, prettyXml } from "./format";
import { prettyHtml } from "./formatHtml";
import type { CodeLanguage } from "./highlight";

export const FORMATS: { id: CodeLanguage; label: string }[] = [
  { id: "json", label: "JSON" },
  { id: "xml", label: "XML" },
  { id: "html", label: "HTML" },
  { id: "yaml", label: "YAML" },
  { id: "text", label: "Text" },
];

const YAML_LINE = /^\s*(#.*|-( .*)?|(- +)?[\w"'.\/-]+\s*:( .*)?)?$/;

/** What a body is: the Content-Type decides when it is specific, otherwise the text itself. */
export function detectFormat(type: string, body: string): CodeLanguage {
  const text = body.trim();
  // Servers often label JSON as text/plain or text/html, so a body that parses as JSON is JSON.
  if (type.includes("json") || (/^[[{]/.test(text) && isValidJson(text))) return "json";
  if (type.includes("html")) return "html";
  if (type.includes("xml")) return "xml";
  if (type.includes("yaml") || type.includes("yml")) return "yaml";
  if (/^<(!doctype html|html[\s>])/i.test(text)) return "html";
  if (/^<[?!A-Za-z_]/.test(text)) return "xml";
  if (/^[[{]/.test(text)) return "json"; // broken or cut off, still best read as JSON
  const lines = text.split("\n", 50);
  const keys = lines.filter((l) => /^[\w"'.-]+\s*:( |$)/.test(l)).length;
  if (text.startsWith("---\n") || (keys >= 2 && lines.every((l) => YAML_LINE.test(l)))) return "yaml";
  return "text";
}

/** Indent a body for reading. YAML is already laid out by its own indentation. */
export function formatBody(body: string, format: CodeLanguage): string {
  if (format === "json") return prettyJson(body);
  if (format === "xml") return prettyXml(body);
  if (format === "html") return prettyHtml(body);
  return body;
}
