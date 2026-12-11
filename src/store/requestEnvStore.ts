import { create } from "zustand";
import { loadData } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";
import { pruneSelection } from "../lib/resolve";
import { useEnvStore } from "./envStore";
import { useRequestStore } from "./requestStore";
import { useSettingsStore } from "./settingsStore";

/** Environment ids chosen for each request, by request id. Only used when the setting is on. */
interface State {
  byRequest: Record<string, string[]>;
  loaded: boolean;
  load: () => Promise<void>;
  remember: (requestId: string, envIds: string[]) => void;
}

export const useRequestEnvStore = create<State>((set) => ({
  byRequest: {},
  loaded: false,
  async load() {
    try {
      const d = await loadData<{ byRequest?: Record<string, string[]> }>("requestenvs");
      set({ byRequest: d?.byRequest ?? {}, loaded: true });
    } catch (e) {
      reportLoadError("request environments", e);
    }
  },
  remember: (requestId, envIds) => set((s) => ({ byRequest: { ...s.byRequest, [requestId]: envIds } })),
}));

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Restore the saved selection for a request, if it has one. Never forces a selection on a request without one. */
export function applyRequestEnvs(requestId: string) {
  const { loaded, byRequest } = useRequestEnvStore.getState();
  if (!loaded || !useSettingsStore.getState().envPerRequest) return;
  const saved = byRequest[requestId];
  if (!saved) return;
  const env = useEnvStore.getState();
  const next = pruneSelection(env.collections, saved);
  if (!same(next, env.selected)) useEnvStore.setState({ selected: next });
}

let applying = false;

// Switching to another request restores its environments.
useRequestStore.subscribe((s, prev) => {
  if (s.activeId === prev.activeId) return;
  applying = true;
  applyRequestEnvs(s.activeId);
  applying = false;
});

// Changing the selection is remembered for the request you are on.
useEnvStore.subscribe((s, prev) => {
  if (applying || s.selected === prev.selected) return;
  if (!useRequestEnvStore.getState().loaded || !useSettingsStore.getState().envPerRequest) return;
  useRequestEnvStore.getState().remember(useRequestStore.getState().activeId, s.selected);
});

// Turning the setting on applies the current request's saved selection.
useSettingsStore.subscribe((s, prev) => {
  if (s.envPerRequest && !prev.envPerRequest) applyRequestEnvs(useRequestStore.getState().activeId);
});

useRequestEnvStore.subscribe((s, prev) => {
  if (!s.loaded || s.byRequest === prev.byRequest) return;
  scheduleSave("requestenvs", 300, () => ({ byRequest: s.byRequest }));
});
