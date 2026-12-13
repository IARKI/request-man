import { useScriptVars } from "../store/scriptVarStore";
import { useState } from "react";
import { interpolate, resolveVariables } from "../lib/resolve";
import { fetchClientCredentialsToken } from "../lib/oauth";
import type { Auth } from "../lib/types";
import { useEnvStore } from "../store/envStore";
import { useActiveTab, useRequestStore } from "../store/requestStore";

const inputCls = "h-9 rounded-lg border border-line bg-bg px-3 outline-none focus:border-accent";
const label = "text-[11px] tracking-wide text-muted uppercase";

function Field({ name, value, onChange, placeholder, type = "text", mono = true }: { name: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; mono?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={label}>{name}</span>
      <input type={type} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} className={`${inputCls} ${mono ? "font-mono" : ""}`} />
    </label>
  );
}

export default function AuthEditor() {
  const { draft } = useActiveTab();
  const patch = useRequestStore((s) => s.patch);
  const collections = useEnvStore((s) => s.collections);
  const selected = useEnvStore((s) => s.selected);
  const [status, setStatus] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const { auth } = draft;
  const set = (a: Auth) => patch({ auth: a });

  const getToken = async () => {
    if (auth.type !== "oauth2") return;
    const vars = resolveVariables(collections, selected, null, useScriptVars.getState().vars);
    const fill = (t: string) => interpolate(t, vars).text;
    setStatus({ busy: true, error: null });
    try {
      const accessToken = await fetchClientCredentialsToken({ tokenUrl: fill(auth.tokenUrl), clientId: fill(auth.clientId), clientSecret: fill(auth.clientSecret), scope: fill(auth.scope) });
      set({ ...auth, accessToken });
      setStatus({ busy: false, error: null });
    } catch (e) {
      setStatus({ busy: false, error: e instanceof Error ? e.message : String(e) });
    }
  };

  const change = (t: string) => {
    const next: Record<string, Auth> = {
      none: { type: "none" },
      bearer: { type: "bearer", token: "" },
      basic: { type: "basic", username: "", password: "" },
      apikey: { type: "apikey", key: "X-API-Key", value: "", in: "header" },
      oauth2: { type: "oauth2", tokenUrl: "", clientId: "", clientSecret: "", scope: "", accessToken: "" },
    };
    setStatus({ busy: false, error: null });
    set(next[t]);
  };

  return (
    <div className="flex max-w-md flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className={label}>Type</span>
        <select aria-label="Auth type" value={auth.type} onChange={(e) => change(e.target.value)} className={inputCls}>
          <option value="none">No auth</option>
          <option value="bearer">Bearer token</option>
          <option value="basic">Basic auth</option>
          <option value="apikey">API key</option>
          <option value="oauth2">OAuth 2.0 (client credentials)</option>
        </select>
      </label>
      {auth.type === "bearer" && <Field name="Token" value={auth.token} placeholder="{{token}}" onChange={(token) => set({ ...auth, token })} />}
      {auth.type === "basic" && (
        <>
          <Field name="Username" value={auth.username} mono={false} onChange={(username) => set({ ...auth, username })} />
          <Field name="Password" type="password" value={auth.password} mono={false} onChange={(password) => set({ ...auth, password })} />
        </>
      )}
      {auth.type === "apikey" && (
        <>
          <Field name="Key" value={auth.key} placeholder="X-API-Key" onChange={(key) => set({ ...auth, key })} />
          <Field name="Value" value={auth.value} placeholder="{{apiKey}}" onChange={(value) => set({ ...auth, value })} />
          <label className="flex flex-col gap-1.5">
            <span className={label}>Add to</span>
            <select value={auth.in} onChange={(e) => set({ ...auth, in: e.target.value as "header" | "query" })} className={inputCls}>
              <option value="header">Header</option>
              <option value="query">Query params</option>
            </select>
          </label>
        </>
      )}
      {auth.type === "oauth2" && (
        <>
          <Field name="Access token URL" value={auth.tokenUrl} placeholder="{{authUrl}}/oauth/token" onChange={(tokenUrl) => set({ ...auth, tokenUrl })} />
          <Field name="Client ID" value={auth.clientId} onChange={(clientId) => set({ ...auth, clientId })} />
          <Field name="Client secret" type="password" value={auth.clientSecret} onChange={(clientSecret) => set({ ...auth, clientSecret })} />
          <Field name="Scope (optional)" value={auth.scope} onChange={(scope) => set({ ...auth, scope })} />
          <div className="flex items-center gap-3">
            <button onClick={() => void getToken()} disabled={status.busy || !auth.tokenUrl.trim()} className="h-8 rounded-lg border border-line px-3 text-xs disabled:opacity-50">
              {status.busy ? "Requesting…" : "Get new access token"}
            </button>
            {auth.accessToken && !status.error && <span className="text-xs text-ok">Token received</span>}
          </div>
          {status.error && (
            <div role="alert" className="text-xs text-danger">
              {status.error}
            </div>
          )}
          <Field name="Access token" value={auth.accessToken} placeholder="Fetched above, or paste one" onChange={(accessToken) => set({ ...auth, accessToken })} />
        </>
      )}
      {auth.type !== "none" && <div className="text-xs text-muted">{auth.type === "apikey" ? "Sent as the header or query parameter you chose." : "Sent as an Authorization header."} A header you add yourself takes priority.</div>}
    </div>
  );
}
