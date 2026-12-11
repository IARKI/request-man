import { useSettingsStore } from "../store/settingsStore";
import Dialog from "./Dialog";

const field = "h-9 rounded-lg border border-line bg-bg px-3 outline-none focus:border-accent";

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-accent" />
      <span className="flex flex-col">
        <span>{label}</span>
        <span className="text-muted">{hint}</span>
      </span>
    </label>
  );
}

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettingsStore();

  return (
    <Dialog label="Settings" onClose={onClose} width={480}>
      <div className="px-5 pt-5 pb-1 text-base font-semibold">Settings</div>
      <div className="flex flex-col gap-4 px-5 py-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] tracking-wide text-muted uppercase">Request timeout (seconds)</span>
          <input type="number" min={0} max={600} value={s.timeoutSec} onChange={(e) => s.set({ timeoutSec: e.target.valueAsNumber })} className={`${field} w-32`} />
          <span className="text-muted">{s.timeoutSec === 0 ? "No timeout: requests wait until the server answers or you cancel." : `Requests give up after ${s.timeoutSec} seconds.`}</span>
        </label>
        <Toggle
          label="Switch environments with requests"
          hint="Each request remembers the environments you had selected. Opening it again restores them. A request that never had a selection keeps the current one."
          checked={s.envPerRequest}
          onChange={(envPerRequest) => s.set({ envPerRequest })}
        />
        <Toggle label="Follow redirects" hint="Off shows the 3xx response itself instead of following it." checked={s.followRedirects} onChange={(followRedirects) => s.set({ followRedirects })} />
        <Toggle label="Verify SSL certificates" hint="Turn off only for servers you trust, such as a local one with a self-signed certificate." checked={s.verifySsl} onChange={(verifySsl) => s.set({ verifySsl })} />
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] tracking-wide text-muted uppercase">Proxy</span>
          <input value={s.proxy} onChange={(e) => s.set({ proxy: e.target.value })} placeholder="http://127.0.0.1:8080 (empty: none)" spellCheck={false} className={`${field} font-mono`} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] tracking-wide text-muted uppercase">Theme</span>
          <div className="flex gap-2">
            {(["dark", "light"] as const).map((t) => (
              <button key={t} onClick={() => s.set({ theme: t })} aria-pressed={s.theme === t} className={`h-9 rounded-lg border px-4 capitalize ${s.theme === t ? "border-accent text-accent" : "border-line text-muted hover:text-fg"}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="text-muted">The browser preview ignores redirects, SSL and proxy settings; they apply in the desktop app.</div>
      </div>
      <div className="flex justify-end border-t border-raised px-5 py-3.5">
        <button onClick={onClose} className="h-9 rounded-lg bg-accent px-4 font-semibold text-bg">
          Done
        </button>
      </div>
    </Dialog>
  );
}
