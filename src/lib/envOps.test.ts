import { describe, expect, it } from "vitest";
import { impactOfDeleting, moveItem, removeCollection, removeEnvironments, setCollectionMode } from "./envOps";
import type { EnvStore } from "./types";

const env = (id: string) => ({ id, name: id, color: "#000", variables: [] });
const base = (): EnvStore => ({
  collections: [
    { id: "c1", name: "Deployment", mode: "many", environments: [env("stg"), env("prd")] },
    { id: "c2", name: "Tenant", mode: "one", environments: [env("acme")] },
  ],
  combos: [
    { id: "k1", name: "A", envIds: ["stg", "acme"] },
    { id: "k2", name: "B", envIds: ["acme"] },
  ],
  selected: ["stg", "prd", "acme"],
});

describe("removeCollection", () => {
  it("deletes its environments, selection entries and combo members", () => {
    const r = removeCollection(base(), "c2");
    expect(r.collections.map((c) => c.id)).toEqual(["c1"]);
    expect(r.selected).toEqual(["stg", "prd"]);
    expect(r.combos).toEqual([{ id: "k1", name: "A", envIds: ["stg"] }]);
  });
});

describe("removeEnvironments", () => {
  it("drops combos that become empty", () => {
    expect(removeEnvironments(base(), ["acme"]).combos.map((c) => c.id)).toEqual(["k1"]);
  });
});

describe("impactOfDeleting", () => {
  it("reports active environments and affected combos", () => {
    expect(impactOfDeleting(base(), ["stg", "acme"])).toEqual({ activeNames: ["stg", "acme"], comboNames: ["A", "B"] });
  });
});

describe("setCollectionMode", () => {
  it("keeps only the last active environment when switching to pick one", () => {
    const r = setCollectionMode(base(), "c1", "one");
    expect(r.selected).toEqual(["prd", "acme"]);
  });
  it("leaves selection alone when switching to pick many", () => {
    expect(setCollectionMode(base(), "c2", "many").selected).toEqual(["stg", "prd", "acme"]);
  });
});

describe("moveItem", () => {
  it("swaps neighbours and ignores out-of-range moves", () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    const a = [1, 2];
    expect(moveItem(a, 0, -1)).toBe(a);
  });
});
