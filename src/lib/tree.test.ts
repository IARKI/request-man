import { describe, expect, it } from "vitest";
import { addFolder, addRequest, countContents, findRequest, folderOptions, newFolder, removeNode, renameNode, updateRequest } from "./tree";
import type { Folder, RequestItem } from "./types";

const req = (id: string, name = id): RequestItem => ({
  id,
  name,
  method: "GET",
  url: "",
  params: [],
  headers: [],
  body: { type: "none", content: "", fields: [] },
  auth: { type: "none" },
});
const folder = (id: string, folders: Folder[] = [], requests: RequestItem[] = []): Folder => ({ id, name: id, folders, requests });

const tree = (): Folder[] => [folder("api", [folder("users", [], [req("list"), req("create")])], [req("login")]), folder("other")];

describe("tree", () => {
  it("adds folders at the top and nested", () => {
    const top = addFolder(tree(), null, newFolder("new"));
    expect(top.map((f) => f.name)).toEqual(["api", "other", "new"]);
    const nested = addFolder(tree(), "users", folder("deep"));
    expect(nested[0].folders[0].folders.map((f) => f.id)).toEqual(["deep"]);
  });
  it("adds a request after a given sibling", () => {
    const t = addRequest(tree(), "users", req("mid"), "list");
    expect(t[0].folders[0].requests.map((r) => r.id)).toEqual(["list", "mid", "create"]);
  });
  it("updates and renames requests and folders", () => {
    expect(findRequest(updateRequest(tree(), { ...req("list"), url: "x" }), "list")?.request.url).toBe("x");
    const t = renameNode(renameNode(tree(), "list", "Renamed"), "users", "People");
    expect(findRequest(t, "list")?.request.name).toBe("Renamed");
    expect(t[0].folders[0].name).toBe("People");
  });
  it("finds a request with its folder path", () => {
    expect(findRequest(tree(), "create")?.path.map((f) => f.id)).toEqual(["api", "users"]);
    expect(findRequest(tree(), "nope")).toBeNull();
  });
  it("removing a folder reports every request inside it", () => {
    const r = removeNode(tree(), "api");
    expect(r.collections.map((f) => f.id)).toEqual(["other"]);
    expect(r.removed.sort()).toEqual(["create", "list", "login"]);
  });
  it("removing a request removes only that request", () => {
    const r = removeNode(tree(), "list");
    expect(r.removed).toEqual(["list"]);
    expect(findRequest(r.collections, "create")).not.toBeNull();
  });
  it("counts contents and lists folder options", () => {
    expect(countContents(tree()[0])).toEqual({ requests: 3, folders: 1 });
    expect(folderOptions(tree()).map((o) => `${o.depth}:${o.path}`)).toEqual(["0:api", "1:api / users", "0:other"]);
  });
});

import { moveNode } from "./tree";

describe("moveNode", () => {
  const ids = (fs: Folder[]) => fs.map((f) => f.id);
  it("reorders requests within a folder", () => {
    const t = moveNode(tree(), "create", "users", "list");
    expect(t[0].folders[0].requests.map((r) => r.id)).toEqual(["create", "list"]);
  });
  it("moves a request into another folder, at the end by default", () => {
    const t = moveNode(tree(), "login", "users");
    expect(t[0].requests).toEqual([]);
    expect(t[0].folders[0].requests.map((r) => r.id)).toEqual(["list", "create", "login"]);
  });
  it("moves a folder to the top level before another", () => {
    const t = moveNode(tree(), "users", null, "api");
    expect(ids(t)).toEqual(["users", "api", "other"]);
    expect(t[1].folders).toEqual([]);
  });
  it("refuses to move a folder into itself or its descendant", () => {
    const t = tree();
    expect(moveNode(t, "api", "api")).toBe(t);
    expect(moveNode(t, "api", "users")).toBe(t);
  });
  it("refuses to put a request at the top level, and ignores unknown ids", () => {
    const t = tree();
    expect(moveNode(t, "login", null)).toBe(t);
    expect(moveNode(t, "nope", "other")).toBe(t);
  });
  it("keeps every request when moving a folder with contents", () => {
    const t = moveNode(tree(), "users", "other");
    expect(findRequest(t, "list")?.path.map((f) => f.id)).toEqual(["other", "users"]);
  });
});
