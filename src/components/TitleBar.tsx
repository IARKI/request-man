import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import pkg from "../../package.json";

const BUTTON = "flex h-full w-11 items-center justify-center text-muted";
const ICON = { width: 10, height: 10, viewBox: "0 0 10 10", fill: "none", stroke: "currentColor", "aria-hidden": true } as const;

/** Replaces the system title bar: drag it to move the window, double-click it to maximize. */
export default function TitleBar() {
  // In a plain browser there is no window to control, so only the name is shown.
  const desktop = "__TAURI_INTERNALS__" in window;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    const win = getCurrentWindow();
    const sync = () => void win.isMaximized().then(setMaximized);
    sync();
    const off = win.onResized(sync);
    return () => void off.then((f) => f());
  }, [desktop]);

  return (
    // Above the dialog backdrops, so the window can always be moved and closed.
    <div data-tauri-drag-region className="relative z-[70] flex h-9 shrink-0 items-center justify-between border-b border-raised bg-panel pl-3 select-none">
      {/* pointer-events-none lets a press on the logo or name reach the drag region behind it. */}
      <span className="pointer-events-none flex items-center gap-2 font-semibold">
        <img src="/images/logo.png" alt="" className="h-5 w-auto rounded" />
        RequestMan
        <span className="text-xs font-normal text-muted">v{pkg.version}</span>
      </span>
      {desktop && (
        <div className="flex h-full">
          <button aria-label="Minimize" title="Minimize" onClick={() => void getCurrentWindow().minimize()} className={`${BUTTON} hover:bg-raised hover:text-fg`}>
            <svg {...ICON}>
              <path d="M0 5h10" />
            </svg>
          </button>
          <button aria-label={maximized ? "Restore" : "Maximize"} title={maximized ? "Restore" : "Maximize"} onClick={() => void getCurrentWindow().toggleMaximize()} className={`${BUTTON} hover:bg-raised hover:text-fg`}>
            <svg {...ICON}>{maximized ? <path d="M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" /> : <path d="M.5.5h9v9h-9z" />}</svg>
          </button>
          <button aria-label="Close" title="Close" onClick={() => void getCurrentWindow().close()} className={`${BUTTON} hover:bg-danger hover:text-white`}>
            <svg {...ICON}>
              <path d="M.5.5l9 9M9.5.5l-9 9" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
