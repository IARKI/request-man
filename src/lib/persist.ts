import { create } from "zustand";
import { saveData, type StoreName } from "./ipc";

/** Problems the user should know about (a file that could not be read or written). */
interface Notices {
  items: { key: string; text: string }[];
  report: (key: string, text: string) => void;
  clear: (key: string) => void;
}

export const useNotices = create<Notices>((set) => ({
  items: [],
  report: (key, text) => set((s) => ({ items: [...s.items.filter((i) => i.key !== key), { key, text }] })),
  clear: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key) })),
}));

const timers = new Map<StoreName, ReturnType<typeof setTimeout>>();
const builders = new Map<StoreName, () => unknown>();

async function write(name: StoreName) {
  const build = builders.get(name);
  builders.delete(name);
  timers.delete(name);
  if (!build) return;
  try {
    await saveData(name, build());
    useNotices.getState().clear(`save-${name}`);
  } catch (e) {
    useNotices.getState().report(`save-${name}`, `Could not save ${name}: ${String(e)}. Your latest changes are not on disk.`);
  }
}

/** Save `build()` soon. Later calls for the same file replace earlier ones. */
export function scheduleSave(name: StoreName, delayMs: number, build: () => unknown) {
  builders.set(name, build);
  clearTimeout(timers.get(name));
  timers.set(name, setTimeout(() => void write(name), delayMs));
}

/** Write everything that is waiting right now, e.g. before the window closes. */
export async function flushSaves() {
  const names = [...builders.keys()];
  names.forEach((n) => clearTimeout(timers.get(n)));
  await Promise.all(names.map(write));
}

export function reportLoadError(name: string, e: unknown) {
  useNotices.getState().report(`load-${name}`, `Could not read ${name}: ${String(e)}. Saving ${name} is turned off so the file on disk stays untouched.`);
}
