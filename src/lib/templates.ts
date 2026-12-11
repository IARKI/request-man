import type { EnvCollection } from "./types";

export type TemplateKey = "deployment" | "tenant" | "personal";

export const ENV_COLORS = ["#38bdf8", "#f472b6", "#fbbf24", "#4ade80", "#f87171", "#5eead4"];
export const envColor = (index: number) => ENV_COLORS[index % ENV_COLORS.length];

export const TEMPLATES: { key: TemplateKey; name: string; summary: string; mode: "one" | "many" }[] = [
  { key: "deployment", name: "Deployment", summary: "Staging, Production", mode: "one" },
  { key: "tenant", name: "Tenant", summary: "One environment per customer", mode: "one" },
  { key: "personal", name: "Personal", summary: "Local overrides and debug flags", mode: "many" },
];

const v = (key: string, value: string, secret = false) => ({ key, value, secret });

/** Build a ready-to-edit collection. `colorOffset` keeps colors varied across collections. */
export function buildTemplate(key: TemplateKey, colorOffset: number): EnvCollection {
  const t = TEMPLATES.find((x) => x.key === key)!;
  const envs: Record<TemplateKey, [string, ReturnType<typeof v>[]][]> = {
    deployment: [
      ["Staging", [v("baseUrl", "https://staging.example.com"), v("token", "", true)]],
      ["Production", [v("baseUrl", "https://example.com"), v("token", "", true)]],
    ],
    tenant: [
      ["Acme", [v("tenantId", "acme")]],
      ["Globex", [v("tenantId", "globex")]],
    ],
    personal: [["Local overrides", [v("baseUrl", "http://localhost:3000")]]],
  };
  return {
    id: crypto.randomUUID(),
    name: t.name,
    mode: t.mode,
    environments: envs[key].map(([name, variables], i) => ({
      id: crypto.randomUUID(),
      name,
      color: envColor(colorOffset + i),
      variables,
    })),
  };
}
