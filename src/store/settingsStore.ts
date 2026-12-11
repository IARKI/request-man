import { create } from "zustand";
import { loadData } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";

export type Theme = "dark" | "light";

export interface Settings {
  /** Seconds before a request gives up. 0 disables the timeout. */
  timeoutSec: number;
  followRedirects: boolean;
  verifySsl: boolean;
  /** e.g. http://127.0.0.1:8080. Empty means no proxy. */
  proxy: string;
  theme: Theme;
  /** Remember the selected environments per request and restore them when switching requests. */
  envPerRequest: boolean;
}

interface State extends Settings {
  loaded: boolean;
  load: () => Promise<void>;
  set: (patch: Partial<Settings>) => void;
}

export const DEFAULT_TIMEOUT_SEC = 30;
const DEFAULTS: Settings = { timeoutSec: DEFAULT_TIMEOUT_SEC, followRedirects: true, verifySsl: true, proxy: "", theme: "dark", envPerRequest: false };

const KEYS = Object.keys(DEFAULTS) as (keyof Settings)[];
const pick = (s: Settings): Settings => Object.fromEntries(KEYS.map((k) => [k, s[k]])) as unknown as Settings;

export function applyTheme(theme: Theme) {
  if (typeof document !== "undefined") document.documentElement.dataset.theme = theme;
}

export const useSettingsStore = create<State>((set) => ({
  ...DEFAULTS,
  loaded: false,

  async load() {
    try {
      const d = (await loadData<Partial<Settings>>("settings")) ?? {};
      set({
        timeoutSec: typeof d.timeoutSec === "number" && d.timeoutSec >= 0 ? d.timeoutSec : DEFAULTS.timeoutSec,
        followRedirects: d.followRedirects ?? true,
        verifySsl: d.verifySsl ?? true,
        proxy: typeof d.proxy === "string" ? d.proxy : "",
        theme: d.theme === "light" ? "light" : "dark",
        envPerRequest: d.envPerRequest === true,
        loaded: true,
      });
    } catch (e) {
      reportLoadError("settings", e); // stay unloaded so defaults never overwrite a file we could not read
    }
  },

  set: (patch) => {
    const next = { ...patch };
    if (next.timeoutSec !== undefined) next.timeoutSec = Math.max(0, Math.min(600, Math.round(next.timeoutSec) || 0));
    set(next);
  },
}));

useSettingsStore.subscribe((s, prev) => {
  applyTheme(s.theme);
  if (!s.loaded || KEYS.every((k) => s[k] === prev[k])) return;
  scheduleSave("settings", 300, () => pick(s));
});
