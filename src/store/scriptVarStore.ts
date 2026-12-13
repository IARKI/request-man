import { create } from "zustand";

/** Variables set with rm.variables.set(). They live until the app closes and override environments. */
interface State {
  vars: Record<string, string>;
  replace: (vars: Record<string, string>) => void;
  clear: () => void;
}

export const useScriptVars = create<State>((set) => ({
  vars: {},
  replace: (vars) => set({ vars }),
  clear: () => set({ vars: {} }),
}));
