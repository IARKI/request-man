import type { Folder, RequestItem } from "./types";

export const newFolder = (name: string): Folder => ({ id: crypto.randomUUID(), name, folders: [], requests: [] });

/** Add a folder under `parentId`, or at the top level when parentId is null. */
export function addFolder(cols: Folder[], parentId: string | null, folder: Folder): Folder[] {
  if (parentId === null) return [...cols, folder];
  return cols.map((f) =>
    f.id === parentId ? { ...f, folders: [...f.folders, folder] } : { ...f, folders: addFolder(f.folders, parentId, folder) },
  );
}

export function addRequest(cols: Folder[], folderId: string, req: RequestItem, afterId?: string): Folder[] {
  return cols.map((f) => {
    if (f.id !== folderId) return { ...f, folders: addRequest(f.folders, folderId, req, afterId) };
    const i = afterId ? f.requests.findIndex((r) => r.id === afterId) : -1;
    const requests = i >= 0 ? [...f.requests.slice(0, i + 1), req, ...f.requests.slice(i + 1)] : [...f.requests, req];
    return { ...f, requests };
  });
}

export function updateRequest(cols: Folder[], req: RequestItem): Folder[] {
  return cols.map((f) => ({
    ...f,
    requests: f.requests.map((r) => (r.id === req.id ? req : r)),
    folders: updateRequest(f.folders, req),
  }));
}

/** Rename a folder or a request, whichever has this id. */
export function renameNode(cols: Folder[], id: string, name: string): Folder[] {
  return cols.map((f) => ({
    ...f,
    name: f.id === id ? name : f.name,
    requests: f.requests.map((r) => (r.id === id ? { ...r, name } : r)),
    folders: renameNode(f.folders, id, name),
  }));
}

/** Remove a folder (with everything inside) or a request. Reports every request id that disappeared. */
export function removeNode(cols: Folder[], id: string): { collections: Folder[]; removed: string[] } {
  const removed: string[] = [];
  const gather = (f: Folder) => {
    f.requests.forEach((r) => removed.push(r.id));
    f.folders.forEach(gather);
  };
  const walk = (list: Folder[]): Folder[] =>
    list
      .filter((f) => {
        if (f.id !== id) return true;
        gather(f);
        return false;
      })
      .map((f) => ({
        ...f,
        folders: walk(f.folders),
        requests: f.requests.filter((r) => {
          if (r.id !== id) return true;
          removed.push(r.id);
          return false;
        }),
      }));
  return { collections: walk(cols), removed };
}

export function findRequest(cols: Folder[], id: string, trail: Folder[] = []): { request: RequestItem; path: Folder[] } | null {
  for (const f of cols) {
    const hit = f.requests.find((r) => r.id === id);
    if (hit) return { request: hit, path: [...trail, f] };
    const deeper = findRequest(f.folders, id, [...trail, f]);
    if (deeper) return deeper;
  }
  return null;
}

export function findFolder(cols: Folder[], id: string): Folder | null {
  for (const f of cols) {
    if (f.id === id) return f;
    const deeper = findFolder(f.folders, id);
    if (deeper) return deeper;
  }
  return null;
}

export function countContents(f: Folder): { requests: number; folders: number } {
  return f.folders.reduce(
    (n, c) => {
      const inner = countContents(c);
      return { requests: n.requests + inner.requests, folders: n.folders + 1 + inner.folders };
    },
    { requests: f.requests.length, folders: 0 },
  );
}

/** Flat list of every folder with its depth, for pickers. */
export function folderOptions(cols: Folder[], depth = 0, trail: string[] = []): { id: string; name: string; depth: number; path: string }[] {
  return cols.flatMap((f) => [
    { id: f.id, name: f.name, depth, path: [...trail, f.name].join(" / ") },
    ...folderOptions(f.folders, depth + 1, [...trail, f.name]),
  ]);
}

export function copyOf(req: RequestItem): RequestItem {
  return { ...structuredClone(req), id: crypto.randomUUID(), name: `${req.name} copy` };
}

/**
 * Move a folder or request into `parentId` (null = top level, folders only), placed before the
 * sibling `beforeId` or at the end. Returns the tree unchanged for impossible moves, such as
 * putting a folder inside itself or a request at the top level.
 */
export function moveNode(cols: Folder[], id: string, parentId: string | null, beforeId?: string): Folder[] {
  const folder = findFolder(cols, id);
  const request = folder ? null : (findRequest(cols, id)?.request ?? null);
  if (!folder && !request) return cols;
  if (beforeId === id) return cols;
  if (parentId !== null && !findFolder(cols, parentId)) return cols;
  if (folder && parentId !== null && findFolder([folder], parentId)) return cols; // into itself or a descendant
  if (request && parentId === null) return cols;

  const place = <T extends { id: string }>(list: T[], item: T): T[] => {
    const i = beforeId ? list.findIndex((x) => x.id === beforeId) : -1;
    return i >= 0 ? [...list.slice(0, i), item, ...list.slice(i)] : [...list, item];
  };
  const without = removeNode(cols, id).collections;
  if (folder && parentId === null) return place(without, folder);
  const into = (list: Folder[]): Folder[] =>
    list.map((f) =>
      f.id === parentId
        ? { ...f, folders: folder ? place(f.folders, folder) : f.folders, requests: request ? place(f.requests, request) : f.requests }
        : { ...f, folders: into(f.folders) },
    );
  return into(without);
}

/** The top-level collection a request lives in, or null when it is not saved anywhere. */
export function rootOf(cols: Folder[], requestId: string): Folder | null {
  const has = (f: Folder): boolean => f.requests.some((r) => r.id === requestId) || f.folders.some(has);
  return cols.find(has) ?? null;
}
