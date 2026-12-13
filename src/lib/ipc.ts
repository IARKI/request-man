import { invoke } from "@tauri-apps/api/core";
import type { HttpResponse } from "./types";

export interface SendArgs {
  /** Identifies the request so it can be cancelled. */
  requestId: string;
  method: string;
  url: string;
  headers: { key: string; value: string }[];
  body?: string;
  multipart?: { name: string; value: string; isFile: boolean }[];
  timeoutMs?: number;
  followRedirects?: boolean;
  verifySsl?: boolean;
  proxy?: string;
}

// In a plain browser (npm run dev, no Tauri) fall back to fetch/localStorage so the UI can be developed.
// The browser path is subject to CORS; the real app sends from Rust and is not.
const inTauri = () => "__TAURI_INTERNALS__" in window;

export const CANCELLED = "Request cancelled.";
const controllers = new Map<string, AbortController>();

export function cancelRequest(requestId: string): void {
  if (inTauri()) void invoke("cancel_request", { requestId });
  else controllers.get(requestId)?.abort();
}

export async function sendRequest(args: SendArgs): Promise<HttpResponse> {
  if (inTauri()) return invoke<HttpResponse>("send_request", { args });
  const start = performance.now();
  let formData: FormData | undefined;
  if (args.multipart) {
    // The browser fallback cannot read files from disk, so only text fields are sent here.
    formData = new FormData();
    for (const p of args.multipart) if (!p.isFile) formData.append(p.name, p.value);
  }
  const controller = new AbortController();
  controllers.set(args.requestId, controller);
  const timer = args.timeoutMs ? setTimeout(() => controller.abort("timeout"), args.timeoutMs) : undefined;
  let res: Response;
  let body: string;
  try {
    res = await fetch(args.url, {
      method: args.method,
      headers: Object.fromEntries(args.headers.map((h) => [h.key, h.value])),
      body: formData ?? args.body,
      redirect: args.followRedirects === false ? "manual" : "follow",
      signal: controller.signal,
    });
    body = await res.text();
  } catch (e) {
    if (controller.signal.reason === "timeout") throw new Error("The request timed out.");
    if (e instanceof DOMException && e.name === "AbortError") throw new Error(CANCELLED);
    throw e;
  } finally {
    clearTimeout(timer);
    controllers.delete(args.requestId);
  }
  return {
    status: res.status,
    statusText: res.statusText,
    headers: [...res.headers.entries()],
    body,
    timeMs: Math.round(performance.now() - start),
    sizeBytes: new TextEncoder().encode(body).length,
    isBinary: false,
    bodyBase64: null,
    truncated: false,
  };
}

export type StoreName = "collections" | "environments" | "history" | "settings" | "session" | "requestenvs" | "flows";
const lsKey = (name: StoreName) => `requestman:${name}`;

/** Returns null when the file does not exist yet. */
export async function loadData<T>(name: StoreName): Promise<T | null> {
  const raw = inTauri() ? await invoke<string | null>("load_data", { name }) : localStorage.getItem(lsKey(name));
  return raw === null ? null : (JSON.parse(raw) as T);
}

export async function saveData(name: StoreName, data: unknown): Promise<void> {
  const content = JSON.stringify(data, null, 2);
  if (inTauri()) await invoke<void>("save_data", { name, content });
  else localStorage.setItem(lsKey(name), content);
}
