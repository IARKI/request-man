import { useEffect, useMemo, useState } from "react";
import EnvPicker from "./components/EnvPicker";
import Icon from "./components/Icon";
import ManageEnvironments from "./components/ManageEnvironments";
import RequestEditor from "./components/RequestEditor";
import SaveRequestDialog from "./components/SaveRequestDialog";
import { applyRequestEnvs, useRequestEnvStore } from "./store/requestEnvStore";
import SettingsDialog from "./components/SettingsDialog";
import SplitPane from "./components/SplitPane";
import Sidebar from "./components/Sidebar";
import TabStrip from "./components/TabStrip";
import TitleBar from "./components/TitleBar";
import ResponseViewer from "./components/ResponseViewer";
import { buildRequest, requestTexts } from "./lib/buildRequest";
import { extractVariables, resolveVariables } from "./lib/resolve";
import { flushSaves, useNotices } from "./lib/persist";
import { rootOf } from "./lib/tree";
import { requestSave } from "./store/actions";
import { useCollectionStore } from "./store/collectionStore";
import { useEnvStore } from "./store/envStore";
import { useFlowStore } from "./store/flowStore";
import { useFlowUi } from "./store/flowUiStore";
import FlowEditor from "./components/flow/FlowEditor";
import { useHistoryStore } from "./store/historyStore";
import { useScriptVars } from "./store/scriptVarStore";
import { useSettingsStore } from "./store/settingsStore";
import { useActiveTab, useRequestStore } from "./store/requestStore";

export default function App() {
  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <div className="min-h-0 flex-1">
        <Workspace />
      </div>
    </div>
  );
}

function Workspace() {
  const { collections, selected, load } = useEnvStore();
  const loadCollections = useCollectionStore((s) => s.load);
  const loadHistory = useHistoryStore((s) => s.load);
  const loadSettings = useSettingsStore((s) => s.load);
  const loadSession = useRequestStore((s) => s.loadSession);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { id: activeId, draft } = useActiveTab();
  const send = useRequestStore((s) => s.send);
  const saveDialogFor = useRequestStore((s) => s.saveDialogFor);
  const [managing, setManaging] = useState(false);

  useEffect(() => {
    // The session is restored last: it checks open tabs against the loaded collections.
    void Promise.all([load(), loadCollections(), loadHistory(), loadSettings(), useRequestEnvStore.getState().load(), useFlowStore.getState().load()])
      .then(loadSession)
      .then(() => applyRequestEnvs(useRequestStore.getState().activeId));
  }, [load, loadCollections, loadHistory, loadSettings, loadSession]);

  // Ctrl/Cmd+Enter sends, Ctrl/Cmd+S saves, from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (e.key === "Enter") void send();
      if (k === "t") {
        e.preventDefault();
        useRequestStore.getState().newTab();
      }
      if (k === "w") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("requestman:close-tab", { detail: activeId }));
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const { tabs, setActive } = useRequestStore.getState();
        const i = tabs.findIndex((t) => t.id === activeId);
        setActive(tabs[(i + (e.shiftKey ? tabs.length - 1 : 1)) % tabs.length].id);
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        requestSave(activeId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [send, activeId]);

  const used = useMemo(() => [...new Set(requestTexts(draft).flatMap(extractVariables))], [draft]);
  const saved = useCollectionStore((s) => s.collections);
  const scriptVars = useScriptVars((s) => s.vars);
  const missing = useMemo(() => {
    const root = rootOf(saved, activeId);
    return buildRequest(draft, resolveVariables(collections, selected, root ? { name: root.name, variables: root.variables ?? [] } : null, scriptVars)).missing;
  }, [draft, collections, selected, saved, activeId, scriptVars]);
  const notices = useNotices((s) => s.items);

  // Closing the window writes anything still waiting to be saved first.
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) {
      const onHide = () => void flushSaves();
      window.addEventListener("pagehide", onHide);
      return () => window.removeEventListener("pagehide", onHide);
    }
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      off = await win.onCloseRequested(async (e) => {
        e.preventDefault();
        await flushSaves();
        await win.destroy();
      });
    });
    return () => off?.();
  }, []);

  const view = useFlowUi((s) => s.view);
  const openFlowId = useFlowUi((s) => s.openFlowId);

  if (managing) return <ManageEnvironments onDone={() => setManaging(false)} />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* One row: the request tabs on the left, settings and environments on the right. */}
          <header className="flex h-12 shrink-0 bg-panel">
            {view === "flows" ? <div className="flex-1 border-b border-raised" /> : <TabStrip />}
            <div className="flex shrink-0 items-center gap-2 border-b border-raised px-2">
              <button aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-raised text-muted hover:text-fg">
                <Icon name="gear" size={16} />
              </button>
              <EnvPicker used={used} missing={missing} onManage={() => setManaging(true)} />
            </div>
          </header>
          {notices.length > 0 && (
            <div role="alert" className="flex flex-col gap-1 border-b border-danger/40 bg-danger/10 px-4 py-2 text-danger">
              {notices.map((n) => (
                <div key={n.key} className="flex items-start gap-3">
                  <span className="flex-1">{n.text}</span>
                  <button onClick={() => useNotices.getState().clear(n.key)} className="shrink-0 underline">
                    Dismiss
                  </button>
                </div>
              ))}
            </div>
          )}
          <main className="flex min-h-0 flex-1 flex-col">
            {view === "flows" ? (
              openFlowId ? (
                <FlowEditor flowId={openFlowId} />
              ) : (
                <div className="flex flex-1 items-center justify-center text-muted">Pick a flow on the left, or create one with +.</div>
              )
            ) : (
              <SplitPane top={<RequestEditor key={activeId} />} bottom={<ResponseViewer />} />
            )}
          </main>
        </div>
      </div>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {saveDialogFor && <SaveRequestDialog key={saveDialogFor} tabId={saveDialogFor} />}
    </div>
  );
}
