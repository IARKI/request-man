import { create } from "zustand";
import { buildRequest, validateUrl } from "../lib/buildRequest";
import { CANCELLED, cancelRequest, loadData, sendRequest } from "../lib/ipc";
import { reportLoadError, scheduleSave } from "../lib/persist";
import { findRequest, rootOf } from "../lib/tree";
import { resolveVariables } from "../lib/resolve";
import type { HttpResponse, RequestItem } from "../lib/types";
import { useCollectionStore } from "./collectionStore";
import { useEnvStore } from "./envStore";
import { useHistoryStore } from "./historyStore";
import { normalizeRequest } from "../lib/normalize";
import { useSettingsStore } from "./settingsStore";

export const newRequest = (): RequestItem => ({
  id: crypto.randomUUID(),
  name: "Untitled request",
  method: "GET",
  url: "",
  params: [],
  headers: [],
  body: { type: "none", content: "", fields: [] },
  auth: { type: "none" },
});

/** One open request. tab.id === draft.id, which is also the id of the saved request. */
export interface Tab {
  id: string;
  draft: RequestItem;
  /** JSON of the draft as last saved; null while the request has never been saved. */
  snapshot: string | null;
  response: HttpResponse | null;
  error: string | null;
  busy: boolean;
}

const makeTab = (draft: RequestItem, saved: boolean): Tab => ({
  id: draft.id,
  draft,
  snapshot: saved ? JSON.stringify(draft) : null,
  response: null,
  error: null,
  busy: false,
});

/** Unsaved changes: edited since saving, or a never-saved tab that has something in it. */
export const isDirty = (t: Tab) => (t.snapshot === null ? t.draft.url.trim() !== "" : JSON.stringify(t.draft) !== t.snapshot);

interface State {
  tabs: Tab[];
  activeId: string;
  /** Tab id the Save dialog is open for, if any. */
  saveDialogFor: string | null;
  newTab: () => void;
  openRequest: (req: RequestItem) => void;
  /** Open a copy of a request as a new, unsaved tab (used by history). */
  openCopy: (req: RequestItem) => void;
  setActive: (id: string) => void;
  closeTab: (id: string) => void;
  /** Put tab `id` where tab `beforeId` is (or last when null). */
  moveTab: (id: string, beforeId: string | null) => void;
  closeTabs: (ids: string[]) => void;
  patch: (p: Partial<RequestItem>) => void;
  markSaved: (id: string, saved: RequestItem) => void;
  syncName: (id: string, name: string) => void;
  send: () => Promise<void>;
  /** Cancel the active tab's in-flight request. */
  cancel: () => void;
  /** Restore the open tabs from the last session. Call after collections have loaded. */
  loadSession: () => Promise<void>;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const first = makeTab(newRequest(), false);

const withoutTabs = (s: State, ids: string[]) => {
  const gone = new Set(ids);
  let tabs = s.tabs.filter((t) => !gone.has(t.id));
  if (tabs.length === 0) tabs = [makeTab(newRequest(), false)];
  let activeId = s.activeId;
  if (gone.has(activeId)) {
    const i = s.tabs.findIndex((t) => t.id === activeId);
    activeId = (tabs[Math.min(i, tabs.length - 1)] ?? tabs[0]).id;
  }
  return { tabs, activeId };
};

const mapTab = (tabs: Tab[], id: string, fn: (t: Tab) => Tab) => tabs.map((t) => (t.id === id ? fn(t) : t));

export const useRequestStore = create<State>((set, get) => ({
  tabs: [first],
  activeId: first.id,
  saveDialogFor: null,

  newTab() {
    const t = makeTab(newRequest(), false);
    set((s) => ({ tabs: [...s.tabs, t], activeId: t.id }));
  },

  openRequest(req) {
    const { tabs } = get();
    if (tabs.some((t) => t.id === req.id)) return set({ activeId: req.id });
    // Replace a pristine empty tab instead of piling up blank ones.
    const t = makeTab(structuredClone(req), true);
    const blank = tabs.length === 1 && tabs[0].snapshot === null && !isDirty(tabs[0]) && !tabs[0].response;
    set({ tabs: blank ? [t] : [...tabs, t], activeId: t.id });
  },

  openCopy(req) {
    const t = makeTab({ ...structuredClone(req), id: crypto.randomUUID() }, false);
    const { tabs } = get();
    const blank = tabs.length === 1 && tabs[0].snapshot === null && !isDirty(tabs[0]) && !tabs[0].response;
    set({ tabs: blank ? [t] : [...tabs, t], activeId: t.id });
  },

  setActive: (id) => set({ activeId: id }),
  closeTab: (id) => set((s) => withoutTabs(s, [id])),
  moveTab: (id, beforeId) =>
    set((s) => {
      const tab = s.tabs.find((t) => t.id === id);
      if (!tab || id === beforeId) return s;
      const rest = s.tabs.filter((t) => t.id !== id);
      const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : rest.length;
      return { tabs: [...rest.slice(0, at < 0 ? rest.length : at), tab, ...rest.slice(at < 0 ? rest.length : at)] };
    }),
  closeTabs: (ids) => set((s) => withoutTabs(s, ids)),

  patch: (p) => set((s) => ({ tabs: mapTab(s.tabs, s.activeId, (t) => ({ ...t, draft: { ...t.draft, ...p } })) })),

  markSaved: (id, saved) =>
    set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, draft: saved, snapshot: JSON.stringify(saved) })) })),

  /** A rename done in the sidebar: keep the open tab's name (and its "saved" baseline) in step. */
  syncName: (id, name) =>
    set((s) => ({
      tabs: mapTab(s.tabs, id, (t) => ({
        ...t,
        draft: { ...t.draft, name },
        snapshot: t.snapshot === null ? null : JSON.stringify({ ...(JSON.parse(t.snapshot) as RequestItem), name }),
      })),
    })),

  async send() {
    const tab = get().tabs.find((t) => t.id === get().activeId);
    if (!tab || tab.busy || !tab.draft.url.trim()) return;
    const id = tab.id;
    const { collections, selected } = useEnvStore.getState();
    const root = rootOf(useCollectionStore.getState().collections, id);
    const built = buildRequest(tab.draft, resolveVariables(collections, selected, root ? { name: root.name, variables: root.variables ?? [] } : null));

    // Catch a bad URL up front: the message can name the variables that are missing.
    const invalid = validateUrl(built.url, built.missing);
    if (invalid) {
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, response: null, error: invalid })) }));
      return;
    }

    const record = {
      request: structuredClone(tab.draft),
      url: built.url,
      environments: collections.flatMap((c) => c.environments).filter((e) => selected.includes(e.id)).map((e) => e.name),
    };
    set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, busy: true, error: null })) }));
    try {
      const st = useSettingsStore.getState();
      const response = await sendRequest({
        requestId: id,
        method: built.method,
        url: built.url,
        headers: built.headers,
        body: built.body,
        multipart: built.multipart,
        timeoutMs: st.timeoutSec * 1000,
        followRedirects: st.followRedirects,
        verifySsl: st.verifySsl,
        proxy: st.proxy,
      });
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, response })) }));
      useHistoryStore.getState().add({
        ...record,
        status: response.status,
        statusText: response.statusText,
        error: null,
        timeMs: response.timeMs,
        sizeBytes: response.sizeBytes,
      });
    } catch (e) {
      const error = errorText(e);
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, response: null, error })) }));
      if (error !== CANCELLED) useHistoryStore.getState().add({ ...record, status: null, statusText: "", error, timeMs: null, sizeBytes: null });
    } finally {
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, busy: false })) }));
    }
  },

  cancel: () => cancelRequest(get().activeId),

  async loadSession() {
    try {
      const d = await loadData<SessionFile>("session");
      if (d?.tabs?.length) {
        const cols = useCollectionStore.getState().collections;
        const tabs = d.tabs.map((t) => {
          const tab = makeTab(normalizeRequest(t.draft), false);
          // Only keep the "saved" baseline if that request still exists.
          return { ...tab, snapshot: t.snapshot !== null && findRequest(cols, t.draft.id) ? t.snapshot : null };
        });
        set({ tabs, activeId: tabs.some((t) => t.id === d.activeId) ? d.activeId : tabs[0].id });
      }
      sessionReady = true;
    } catch (e) {
      reportLoadError("session", e); // keep saving off so a read error cannot overwrite the session file
    }
  },
}));

interface SessionFile {
  tabs: { draft: RequestItem; snapshot: string | null }[];
  activeId: string;
}

let sessionReady = false;
useRequestStore.subscribe((s, prev) => {
  if (!sessionReady || (s.tabs === prev.tabs && s.activeId === prev.activeId)) return;
  scheduleSave("session", 300, (): SessionFile => ({ tabs: s.tabs.map(({ draft, snapshot }) => ({ draft, snapshot })), activeId: s.activeId }));
});

export const useActiveTab = () => useRequestStore((s) => s.tabs.find((t) => t.id === s.activeId) ?? s.tabs[0]);
