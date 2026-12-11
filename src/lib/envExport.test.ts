import { describe, expect, it } from "vitest";
import { fromPostmanEnv, fromRequestManEnvs, hasSecrets, postmanFiles, requestManFile, resolveScope, type EnvSource } from "./envExport";

const v = (key: string, value: string, secret = false) => ({ key, value, secret });
const src: EnvSource = {
  collections: [
    { id: "c1", name: "Deployment", mode: "one", environments: [{ id: "stg", name: "Staging", color: "#fbbf24", variables: [v("baseUrl", "https://stg"), v("token", "stg-secret", true)] }, { id: "prd", name: "Production", color: "#f87171", variables: [v("baseUrl", "https://prd")] }] },
    { id: "c2", name: "Tenant", mode: "many", environments: [{ id: "acme", name: "Acme", color: "#38bdf8", variables: [v("tenant", "acme"), v("baseUrl", "https://acme")] }] },
  ],
  combos: [{ id: "k1", name: "Staging + Acme", envIds: ["acme", "stg"] }, { id: "k2", name: "Prod", envIds: ["prd"] }],
  selected: ["stg"],
};

describe("scopes", () => {
  it("resolves each scope to environments in priority order", () => {
    expect(resolveScope(src, { kind: "all" }).envIds).toEqual(["stg", "prd", "acme"]);
    expect(resolveScope(src, { kind: "collection", id: "c2" }).envIds).toEqual(["acme"]);
    expect(resolveScope(src, { kind: "combo", id: "k1" }).envIds).toEqual(["stg", "acme"]);
    expect(resolveScope(src, { kind: "selection" }).mergedName).toBe("Staging");
  });
});

describe("Postman export", () => {
  it("writes one file per environment, secrets blanked unless asked", () => {
    const files = postmanFiles(src, resolveScope(src, { kind: "collection", id: "c1" }), false, false);
    expect(files.map((f) => f.name)).toEqual(["Staging", "Production"]);
    const values = (files[0].json.values as { key: string; value: string; type: string }[]);
    expect(values).toEqual([{ key: "baseUrl", value: "https://stg", type: "default", enabled: true }, { key: "token", value: "", type: "secret", enabled: true }]);
    expect(files[0].json._postman_variable_scope).toBe("environment");
    expect(JSON.stringify(postmanFiles(src, resolveScope(src, { kind: "all" }), false, true))).toContain("stg-secret");
  });
  it("merges a combo into one environment, later collections winning", () => {
    const [f] = postmanFiles(src, resolveScope(src, { kind: "combo", id: "k1" }), true, true);
    expect(f.name).toBe("Staging + Acme");
    const vals = Object.fromEntries((f.json.values as { key: string; value: string }[]).map((x) => [x.key, x.value]));
    expect(vals).toEqual({ baseUrl: "https://acme", token: "stg-secret", tenant: "acme" });
  });
  it("knows when secrets are involved", () => {
    expect(hasSecrets(src, ["stg"])).toBe(true);
    expect(hasSecrets(src, ["prd"])).toBe(false);
  });
});

describe("RequestMan export", () => {
  it("keeps structure and only the combos fully inside the scope", () => {
    const f = requestManFile(src, resolveScope(src, { kind: "all" }), false, true);
    const j = f.json as { collections: { name: string; mode: string }[]; combos: { name: string }[] };
    expect(j.collections.map((c) => [c.name, c.mode])).toEqual([["Deployment", "one"], ["Tenant", "many"]]);
    expect(j.combos.map((c) => c.name)).toEqual(["Staging + Acme", "Prod"]);
    const only = requestManFile(src, resolveScope(src, { kind: "collection", id: "c1" }), false, true).json as { combos: { name: string }[] };
    expect(only.combos.map((c) => c.name)).toEqual(["Prod"]);
    expect(JSON.stringify(f.json)).not.toContain("stg-secret");
  });
  it("round-trips including combos", () => {
    const f = requestManFile(src, resolveScope(src, { kind: "all" }), true, true);
    const back = fromRequestManEnvs(JSON.parse(JSON.stringify(f.json)));
    expect(back.collections.map((c) => c.environments.map((e) => e.name))).toEqual([["Staging", "Production"], ["Acme"]]);
    expect(back.collections[0].environments[0].variables[1]).toEqual({ key: "token", value: "stg-secret", secret: true });
    const combo = back.combos.find((c) => c.name === "Staging + Acme")!;
    const names = combo.envIds.map((id) => back.collections.flatMap((c) => c.environments).find((e) => e.id === id)?.name);
    expect(names).toEqual(["Acme", "Staging"]);
  });
  it("rejects other files", () => {
    expect(() => fromRequestManEnvs({ info: {} })).toThrow(/RequestMan/);
  });
});

describe("Postman import", () => {
  it("reads values and secret types", () => {
    const r = fromPostmanEnv({ name: "Dev", values: [{ key: "a", value: "1", type: "default" }, { key: "k", value: "s", type: "secret" }, { key: "", value: "x" }] });
    expect(r.collections[0].environments[0]).toMatchObject({ name: "Dev", variables: [{ key: "a", value: "1", secret: false }, { key: "k", value: "s", secret: true }] });
  });
});
