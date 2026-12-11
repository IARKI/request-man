import { describe, expect, it } from "vitest";
import { filterFolders } from "./search";
import type { Folder, RequestItem } from "./types";

const req = (name: string, url = "", method = "GET") => ({ id: name, name, url, method }) as unknown as RequestItem;
const tree: Folder[] = [
  { id: "a", name: "Users API", folders: [{ id: "a1", name: "Admin", folders: [], requests: [req("Ban", "/ban", "POST")] }], requests: [req("List", "/users"), req("Get")] },
  { id: "b", name: "Billing", folders: [], requests: [req("Invoice", "/invoices")] },
];

describe("filterFolders", () => {
  it("returns everything for an empty query", () => expect(filterFolders(tree, "  ")).toBe(tree));
  it("keeps matching requests and their path", () => {
    const r = filterFolders(tree, "ban");
    expect(r.map((f) => f.name)).toEqual(["Users API"]);
    expect(r[0].requests).toEqual([]);
    expect(r[0].folders[0].requests.map((x) => x.name)).toEqual(["Ban"]);
  });
  it("keeps a folder whole when its name matches", () => expect(filterFolders(tree, "users api")[0].requests).toHaveLength(2));
  it("matches url and method", () => {
    expect(filterFolders(tree, "invoices")[0].name).toBe("Billing");
    expect(filterFolders(tree, "post")[0].folders[0].requests).toHaveLength(1);
  });
  it("returns nothing when nothing matches", () => expect(filterFolders(tree, "zzz")).toEqual([]));
});
