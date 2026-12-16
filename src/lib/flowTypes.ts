import type { RequestItem } from "./types";

/** A named graph of blocks. Blocks point at the next block by id; `start` is where the run begins. */
export interface Flow {
  id: string;
  name: string;
  /** First block to run. Null while the flow is not connected yet. */
  start: string | null;
  blocks: FlowBlock[];
  /** Where Start sits on the canvas. */
  startPos?: Pos;
}

export interface Pos {
  x: number;
  y: number;
}

export type FlowBlock = RequestBlock | DecisionBlock | SetVarBlock | FinalBlock;

export type RequestSource =
  | { kind: "inline"; request: RequestItem }
  /** Runs the saved request as it is now. `runOwnPreFlow` also runs that request's own pre-flow first. */
  | { kind: "linked"; requestId: string; runOwnPreFlow: boolean };

export interface RequestBlock {
  id: string;
  type: "request";
  /** Name later blocks use: {{steps.<key>.status}}. Unique within the flow. */
  key: string;
  source: RequestSource;
  env: { mode: "inherit" } | { mode: "choose"; envIds: string[] };
  /** Block to run when the request was answered. */
  next: string | null;
  /** Block to run when the request itself failed (network, script, bad URL). Null ends the flow in an error. */
  onError: string | null;
  pos: Pos;
}

export interface DecisionBlock {
  id: string;
  type: "decision";
  name: string;
  /** Checked in order; the first that matches is taken. */
  branches: Branch[];
  /** Taken when no branch matches. */
  else: string | null;
  pos: Pos;
}

/** Sets variables and carries on. Values may use {{variables}} and {{steps.key.…}}. */
export interface SetVarBlock {
  id: string;
  type: "setvar";
  name: string;
  assignments: { key: string; value: string }[];
  /** Also keep them as variables until the app closes, like variables set by scripts. */
  useInSession: boolean;
  /** Also write them into the selected environment with the highest priority. */
  saveToEnv: boolean;
  next: string | null;
  pos: Pos;
}

export interface Branch {
  id: string;
  name: string;
  match: "all" | "any";
  conditions: Condition[];
  to: string | null;
}

export interface FinalBlock {
  id: string;
  type: "final";
  name: string;
  outcome: "success" | "failure";
  /** May use {{variables}} and {{steps.key.…}}. */
  message: string;
  outputs: { key: string; value: string }[];
  /** Make the outputs variables for the rest of the session. */
  useInSession: boolean;
  /** Also write them into the selected environment with the highest priority. */
  saveToEnv: boolean;
  pos: Pos;
}

/* -------------------------------- conditions -------------------------------- */

/** `step` names a request block by key; leave it out to use the request run just before. */
export type CondSource =
  | { kind: "status"; step?: string }
  | { kind: "header"; name: string; step?: string }
  | { kind: "body"; path: string; step?: string }
  | { kind: "time"; step?: string }
  | { kind: "variable"; name: string }
  | { kind: "expression"; code: string };

export type CondOp =
  | "exists"
  | "notExists"
  | "isEmpty"
  | "equals"
  | "notEquals"
  | "contains"
  | "startsWith"
  | "endsWith"
  | "matches"
  | "lt"
  | "lte"
  | "gt"
  | "gte"
  | "inRange"
  | "oneOf"
  | "isNumber"
  | "isText"
  | "isTrue"
  | "isFalse";

export interface Condition {
  id: string;
  source: CondSource;
  op: CondOp;
  /** The value to compare with. May use {{variables}}. Unused by operators that take none. */
  value: string;
}

/** Operators that do not need a value. */
export const NO_VALUE_OPS: CondOp[] = ["exists", "notExists", "isEmpty", "isNumber", "isText", "isTrue", "isFalse"];

/* ------------------------------------ runs ----------------------------------- */

/** What a finished request step leaves behind for later blocks to read. */
export interface StepData {
  key: string;
  status: number;
  statusText: string;
  ok: boolean;
  timeMs: number;
  size: number;
  headers: [string, string][];
  body: string;
  /** The body parsed as JSON, or undefined when it is not JSON. */
  json: unknown;
}

export type TraceStep =
  | {
      type: "request";
      blockId: string;
      key: string;
      startedAt: number;
      durationMs: number;
      method: string;
      url: string;
      status: number | null;
      error: string | null;
      step: StepData | null;
    }
  | {
      type: "decision";
      blockId: string;
      name: string;
      startedAt: number;
      durationMs: number;
      /** Id of the branch taken, "else", or null if the flow could not continue. */
      taken: string | null;
      branches: { id: string; name: string; matched: boolean; conditions: { text: string; passed: boolean; actual: string; error?: string }[] }[];
    }
  | {
      type: "setvar";
      blockId: string;
      name: string;
      startedAt: number;
      durationMs: number;
      assigned: Record<string, string>;
      /** For each variable written to an environment: its "Collection / Environment", or null when none was selected. Absent when not saved to an environment. */
      savedTo?: Record<string, string | null>;
      /** Also kept in memory until the app closes. */
      session: boolean;
      /** Variables left alone because their value used something that has no value: name → the missing references. */
      skipped?: Record<string, string[]>;
    }
  | {
      type: "final";
      blockId: string;
      name: string;
      startedAt: number;
      durationMs: number;
      outcome: "success" | "failure";
      message: string;
      outputs: Record<string, string>;
      savedTo?: Record<string, string | null>;
      session?: boolean;
      skipped?: Record<string, string[]>;
    };

export interface FlowRunResult {
  /** success/failure: a Final block was reached. error: the run could not finish (see `error`). */
  outcome: "success" | "failure" | "error";
  finalId: string | null;
  message: string;
  outputs: Record<string, string>;
  trace: TraceStep[];
  error: string | null;
}

export const newPos = (x = 0, y = 0): Pos => ({ x, y });
