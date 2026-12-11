import { describe, expect, it } from "vitest";
import { interpolate, pruneSelection, resolveVariables, toggleEnvironment } from "./resolve";
import type { EnvCollection } from "./types";

const env = (id: string, vars: Record<string, string>) => ({
  id,
  name: id,
  color: "#000",
  variables: Object.entries(vars).map(([key, value]) => ({ key, value, secret: false })),
});

const cols: EnvCollection[] = [
  { id: "c1", name: "Shared", mode: "many", environments: [env("base", { baseUrl: "a", apiVersion: "v1" })] },
  { id: "c2", name: "Deployment", mode: "one", environments: [env("stg", { baseUrl: "s" }), env("prd", { baseUrl: "p" })] },
  { id: "c3", name: "Tenant", mode: "one", environments: [env("acme", { apiVersion: "v2" })] },
];

describe("resolveVariables", () => {
  it("later collections override earlier ones and record overrides", () => {
    const r = resolveVariables(cols, ["acme", "base", "stg"]);
    const get = (k: string) => r.find((v) => v.key === k)!;
    expect(get("baseUrl").value).toBe("s");
    expect(get("baseUrl").overrides).toEqual(["base"]);
    expect(get("apiVersion").value).toBe("v2");
  });
  it("works with nothing selected", () => {
    expect(resolveVariables(cols, [])).toEqual([]);
  });
});

describe("toggleEnvironment", () => {
  it("pick-one replaces siblings", () => {
    expect(toggleEnvironment(cols, ["base", "stg"], "prd")).toEqual(["base", "prd"]);
  });
  it("can deselect, leaving the collection empty", () => {
    expect(toggleEnvironment(cols, ["base", "stg"], "stg")).toEqual(["base"]);
  });
});

describe("interpolate", () => {
  it("reports missing variables and leaves them as typed", () => {
    const r = interpolate("{{baseUrl}}/{{nope}}", resolveVariables(cols, ["base"]));
    expect(r.text).toBe("a/{{nope}}");
    expect(r.missing).toEqual(["nope"]);
  });
});

describe("pruneSelection", () => {
  it("drops ids of deleted environments", () => {
    expect(pruneSelection(cols, ["base", "gone"])).toEqual(["base"]);
  });
});

import { extractVariables } from "./resolve";
describe("extractVariables", () => {
  it("lists unique names in order", () => {
    expect(extractVariables("{{a}}/{{ b }}/{{a}}")).toEqual(["a", "b"]);
  });
});

describe("resolveVariables empty keys", () => {
  it("ignores variables with a blank key", () => {
    const c: EnvCollection[] = [{ id: "c", name: "C", mode: "many", environments: [env("e", { "": "x", a: "1" })] }];
    expect(resolveVariables(c, ["e"]).map((v) => v.key)).toEqual(["a"]);
  });
});

describe("collection variables and dynamic variables", () => {
  const cv = { name: "API", variables: [{ key: "baseUrl", value: "from-collection", secret: false }, { key: "only", value: "c", secret: false }] };
  it("environments override collection variables", () => {
    const r = resolveVariables(cols, ["base"], cv);
    expect(r.find((v) => v.key === "baseUrl")?.value).toBe("a");
    expect(r.find((v) => v.key === "baseUrl")?.overrides).toEqual(["Collection variables"]);
    expect(r.find((v) => v.key === "only")?.from.environment).toBe("Collection variables");
  });
  it("collection variables apply with no environment selected", () => {
    expect(resolveVariables(cols, [], cv).map((v) => v.key)).toEqual(["baseUrl", "only"]);
  });
  it("fills dynamic variables and does not report them missing", () => {
    const r = interpolate("{{$guid}}/{{$randomInt}}/{{nope}}", []);
    expect(r.missing).toEqual(["nope"]);
    expect(r.text).toMatch(/^[0-9a-f-]{36}\/\d+\/\{\{nope\}\}$/);
  });
});
