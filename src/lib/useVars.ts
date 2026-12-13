import { useMemo } from "react";
import { resolveVariables, type ResolvedVar } from "./resolve";
import { rootOf } from "./tree";
import { useCollectionStore } from "../store/collectionStore";
import { useEnvStore } from "../store/envStore";
import { useRequestStore } from "../store/requestStore";
import { useScriptVars } from "../store/scriptVarStore";

/** The variables in effect for the request being edited: collection variables plus selected environments. */
export function useResolvedVars(): ResolvedVar[] {
  const collections = useEnvStore((s) => s.collections);
  const selected = useEnvStore((s) => s.selected);
  const saved = useCollectionStore((s) => s.collections);
  const activeId = useRequestStore((s) => s.activeId);
  const scriptVars = useScriptVars((s) => s.vars);
  return useMemo(() => {
    const root = rootOf(saved, activeId);
    return resolveVariables(collections, selected, root ? { name: root.name, variables: root.variables ?? [] } : null, scriptVars);
  }, [collections, selected, saved, activeId, scriptVars]);
}
