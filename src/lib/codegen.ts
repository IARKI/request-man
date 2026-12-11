import type { BuiltRequest } from "./buildRequest";

export type Lang = { id: string; label: string; group: string; note: string; gen: (r: BuiltRequest) => string };

const q = (s: string) => JSON.stringify(s); // a double-quoted string valid in JS, Java, Go, C#, PHP-ish contexts
const sq = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "\\r")}'`;
const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const py = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"`;
const ct = (r: BuiltRequest) => r.headers.find((h) => h.key.toLowerCase() === "content-type")?.value ?? "text/plain";
const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

function curl(r: BuiltRequest): string {
  const p = [`curl --request ${r.method} ${shq(r.url)}`];
  r.headers.forEach((h) => p.push(`--header ${shq(`${h.key}: ${h.value}`)}`));
  if (r.multipart) r.multipart.forEach((f) => p.push(`--form ${shq(`${f.name}=${f.isFile ? "@" : ""}${f.value}`)}`));
  else if (r.body !== undefined) p.push(`--data ${shq(r.body)}`);
  return p.join(" \\\n  ");
}

function unirest(r: BuiltRequest): string {
  const m = r.method.toLowerCase();
  const known = ["get", "post", "put", "patch", "delete", "head", "options"].includes(m);
  const lines = [`HttpResponse<String> response = Unirest.${known ? m : "request"}(${known ? "" : q(r.method) + ", "}${q(r.url)})`];
  r.headers.forEach((h) => lines.push(`  .header(${q(h.key)}, ${q(h.value)})`));
  if (r.multipart) r.multipart.forEach((f) => lines.push(f.isFile ? `  .field(${q(f.name)}, new File(${q(f.value)}))` : `  .field(${q(f.name)}, ${q(f.value)})`));
  else if (r.body !== undefined) lines.push(`  .body(${q(r.body)})`);
  lines.push("  .asString();");
  return `// Maven: com.konghq:unirest-java\nimport kong.unirest.*;\n\n${lines.join("\n")}\n\nSystem.out.println(response.getStatus() + " " + response.getBody());`;
}

function okhttp(r: BuiltRequest): string {
  let body = "null";
  const pre: string[] = [];
  if (r.multipart) {
    pre.push("MultipartBody.Builder form = new MultipartBody.Builder().setType(MultipartBody.FORM);");
    r.multipart.forEach((f) => pre.push(f.isFile ? `form.addFormDataPart(${q(f.name)}, ${q(fileName(f.value))}, RequestBody.create(new File(${q(f.value)}), MediaType.parse("application/octet-stream")));` : `form.addFormDataPart(${q(f.name)}, ${q(f.value)});`));
    body = "form.build()";
  } else if (r.body !== undefined) {
    pre.push(`MediaType mediaType = MediaType.parse(${q(ct(r))});`, `RequestBody body = RequestBody.create(${q(r.body)}, mediaType);`);
    body = "body";
  } else if (["POST", "PUT", "PATCH"].includes(r.method)) body = "RequestBody.create(new byte[0])";
  const hs = r.headers.map((h) => `  .addHeader(${q(h.key)}, ${q(h.value)})`).join("\n");
  return `OkHttpClient client = new OkHttpClient();\n${pre.join("\n")}${pre.length ? "\n" : ""}\nRequest request = new Request.Builder()\n  .url(${q(r.url)})\n  .method(${q(r.method)}, ${body})${hs ? "\n" + hs : ""}\n  .build();\n\nResponse response = client.newCall(request).execute();\nSystem.out.println(response.code() + " " + response.body().string());`;
}

function javaHttp(r: BuiltRequest): string {
  const pub = r.multipart ? "/* multipart bodies need a manual encoder with java.net.http: use Unirest or OkHttp */ HttpRequest.BodyPublishers.noBody()" : r.body !== undefined ? `HttpRequest.BodyPublishers.ofString(${q(r.body)})` : "HttpRequest.BodyPublishers.noBody()";
  const hs = r.headers.map((h) => `  .header(${q(h.key)}, ${q(h.value)})`).join("\n");
  return `HttpRequest request = HttpRequest.newBuilder()\n  .uri(URI.create(${q(r.url)}))${hs ? "\n" + hs : ""}\n  .method(${q(r.method)}, ${pub})\n  .build();\n\nHttpResponse<String> response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());\nSystem.out.println(response.statusCode() + " " + response.body());`;
}

function jsFetch(r: BuiltRequest): string {
  const o: string[] = [`  method: ${q(r.method)}`];
  if (r.headers.length) o.push(`  headers: {\n${r.headers.map((h) => `    ${q(h.key)}: ${q(h.value)}`).join(",\n")}\n  }`);
  let pre = "";
  if (r.multipart) {
    pre = "const form = new FormData();\n" + r.multipart.map((f) => (f.isFile ? `form.append(${q(f.name)}, /* File from ${f.value} */ new Blob([]), ${q(fileName(f.value))});` : `form.append(${q(f.name)}, ${q(f.value)});`)).join("\n") + "\n\n";
    o.push("  body: form");
  } else if (r.body !== undefined) o.push(`  body: ${q(r.body)}`);
  return `${pre}const response = await fetch(${q(r.url)}, {\n${o.join(",\n")}\n});\nconsole.log(response.status, await response.text());`;
}

function axios(r: BuiltRequest): string {
  const o = [`  method: ${q(r.method.toLowerCase())}`, `  url: ${q(r.url)}`];
  if (r.headers.length) o.push(`  headers: {\n${r.headers.map((h) => `    ${q(h.key)}: ${q(h.value)}`).join(",\n")}\n  }`);
  let pre = "";
  if (r.multipart) {
    pre = "const form = new FormData();\n" + r.multipart.map((f) => `form.append(${q(f.name)}, ${f.isFile ? `fs.createReadStream(${q(f.value)})` : q(f.value)});`).join("\n") + "\n\n";
    o.push("  data: form");
  } else if (r.body !== undefined) o.push(`  data: ${q(r.body)}`);
  return `import axios from "axios";\n${r.multipart ? 'import fs from "fs";\n' : ""}\n${pre}const response = await axios({\n${o.join(",\n")}\n});\nconsole.log(response.status, response.data);`;
}

function pyRequests(r: BuiltRequest): string {
  const lines = [`import requests\n`, `url = ${py(r.url)}`];
  if (r.headers.length) lines.push(`headers = {\n${r.headers.map((h) => `    ${py(h.key)}: ${py(h.value)}`).join(",\n")}\n}`);
  const args = [`${py(r.method)}`, "url"];
  if (r.headers.length) args.push("headers=headers");
  if (r.multipart) {
    const text = r.multipart.filter((f) => !f.isFile);
    const files = r.multipart.filter((f) => f.isFile);
    if (text.length) lines.push(`data = {${text.map((f) => `${py(f.name)}: ${py(f.value)}`).join(", ")}}`), args.push("data=data");
    if (files.length) lines.push(`files = [${files.map((f) => `(${py(f.name)}, open(${py(f.value)}, "rb"))`).join(", ")}]`), args.push("files=files");
  } else if (r.body !== undefined) {
    lines.push(`payload = ${py(r.body)}`);
    args.push("data=payload");
  }
  return `${lines.join("\n")}\n\nresponse = requests.request(${args.join(", ")})\nprint(response.status_code, response.text)`;
}

function goNative(r: BuiltRequest): string {
  const body = r.body !== undefined ? `strings.NewReader(${q(r.body)})` : "nil";
  const hs = r.headers.map((h) => `  req.Header.Add(${q(h.key)}, ${q(h.value)})`).join("\n");
  const note = r.multipart ? "  // multipart/form-data: build the body with mime/multipart.Writer\n" : "";
  return `package main\n\nimport (\n  "fmt"\n  "io"\n  "net/http"\n  "strings"\n)\n\nfunc main() {\n${note}  req, _ := http.NewRequest(${q(r.method)}, ${q(r.url)}, ${body})\n${hs}${hs ? "\n" : ""}  res, err := http.DefaultClient.Do(req)\n  if err != nil {\n    panic(err)\n  }\n  defer res.Body.Close()\n  out, _ := io.ReadAll(res.Body)\n  fmt.Println(res.StatusCode, string(out))\n}`;
}

function php(r: BuiltRequest): string {
  const opts = [`  CURLOPT_URL => ${sq(r.url)}`, "  CURLOPT_RETURNTRANSFER => true", `  CURLOPT_CUSTOMREQUEST => ${sq(r.method)}`];
  if (r.headers.length) opts.push(`  CURLOPT_HTTPHEADER => [\n${r.headers.map((h) => `    ${sq(`${h.key}: ${h.value}`)}`).join(",\n")}\n  ]`);
  if (r.multipart) opts.push(`  CURLOPT_POSTFIELDS => [\n${r.multipart.map((f) => `    ${sq(f.name)} => ${f.isFile ? `new CURLFile(${sq(f.value)})` : sq(f.value)}`).join(",\n")}\n  ]`);
  else if (r.body !== undefined) opts.push(`  CURLOPT_POSTFIELDS => ${sq(r.body)}`);
  return `<?php\n$curl = curl_init();\ncurl_setopt_array($curl, [\n${opts.join(",\n")}\n]);\n$response = curl_exec($curl);\necho curl_getinfo($curl, CURLINFO_HTTP_CODE) . " " . $response;\ncurl_close($curl);`;
}

function csharp(r: BuiltRequest): string {
  const hs = r.headers.filter((h) => !["content-type", "content-length"].includes(h.key.toLowerCase())).map((h) => `request.Headers.TryAddWithoutValidation(${q(h.key)}, ${q(h.value)});`);
  let content = "";
  if (r.multipart) {
    content = "var content = new MultipartFormDataContent();\n" + r.multipart.map((f) => (f.isFile ? `content.Add(new StreamContent(File.OpenRead(${q(f.value)})), ${q(f.name)}, ${q(fileName(f.value))});` : `content.Add(new StringContent(${q(f.value)}), ${q(f.name)});`)).join("\n") + "\nrequest.Content = content;\n";
  } else if (r.body !== undefined) {
    const [type] = ct(r).split(";");
    content = `request.Content = new StringContent(${q(r.body)}, System.Text.Encoding.UTF8, ${q(type.trim())});\n`;
  }
  return `var client = new HttpClient();\nvar request = new HttpRequestMessage(new HttpMethod(${q(r.method)}), ${q(r.url)});\n${hs.join("\n")}${hs.length ? "\n" : ""}${content}var response = await client.SendAsync(request);\nConsole.WriteLine((int)response.StatusCode + " " + await response.Content.ReadAsStringAsync());`;
}

function ruby(r: BuiltRequest): string {
  const cls = { GET: "Get", POST: "Post", PUT: "Put", PATCH: "Patch", DELETE: "Delete", HEAD: "Head", OPTIONS: "Options" }[r.method] ?? "Get";
  const hs = r.headers.map((h) => `request[${sq(h.key)}] = ${sq(h.value)}`).join("\n");
  const body = r.multipart ? `request.set_form([${r.multipart.map((f) => (f.isFile ? `[${sq(f.name)}, File.open(${sq(f.value)})]` : `[${sq(f.name)}, ${sq(f.value)}]`)).join(", ")}], "multipart/form-data")\n` : r.body !== undefined ? `request.body = ${sq(r.body)}\n` : "";
  return `require "uri"\nrequire "net/http"\n\nurl = URI(${sq(r.url)})\nhttp = Net::HTTP.new(url.host, url.port)\nhttp.use_ssl = url.scheme == "https"\n\nrequest = Net::HTTP::${cls}.new(url)\n${hs}${hs ? "\n" : ""}${body}\nresponse = http.request(request)\nputs response.code, response.body`;
}

export const LANGS: Lang[] = [
  { id: "curl", label: "cURL", group: "Shell", note: "Command line", gen: curl },
  { id: "java-unirest", label: "Unirest", group: "Java", note: "unirest-java 4.x · synchronous client", gen: unirest },
  { id: "java-okhttp", label: "OkHttp", group: "Java", note: "OkHttp 4.x", gen: okhttp },
  { id: "java-http", label: "java.net.http", group: "Java", note: "Built into Java 11+", gen: javaHttp },
  { id: "js-fetch", label: "fetch", group: "JavaScript", note: "Browser and Node 18+", gen: jsFetch },
  { id: "js-axios", label: "Axios", group: "JavaScript", note: "axios package", gen: axios },
  { id: "python", label: "requests", group: "Python", note: "requests package", gen: pyRequests },
  { id: "go", label: "net/http", group: "Go", note: "Standard library", gen: goNative },
  { id: "php", label: "cURL", group: "PHP", note: "PHP cURL extension", gen: php },
  { id: "csharp", label: "HttpClient", group: "C#", note: ".NET 6+", gen: csharp },
  { id: "ruby", label: "Net::HTTP", group: "Ruby", note: "Standard library", gen: ruby },
];

export const generate = (lang: string, r: BuiltRequest) => (LANGS.find((l) => l.id === lang) ?? LANGS[0]).gen(r);
