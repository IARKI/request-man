import { create } from "zustand";

/** Which part of the sidebar is showing, and which flow is open on the canvas. */
interface State {
  view: "collections" | "history" | "flows";
  setView: (v: State["view"]) => void;
  openFlowId: string | null;
  openFlow: (id: string | null) => void;
}

export const useFlowUi = create<State>((set) => ({
  view: "collections",
  setView: (view) => set({ view }),
  openFlowId: null,
  openFlow: (openFlowId) => set({ openFlowId, view: openFlowId ? "flows" : "collections" }),
}));
