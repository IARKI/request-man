import { describe, expect, it } from "vitest";
import { shouldRunPreFlow } from "./preFlow";
import type { PreFlow } from "./types";

const pf = (p: Partial<PreFlow>): PreFlow => ({ flowId: "f", when: "every", onFailure: "stop", ...p });

describe("shouldRunPreFlow", () => {
  it("every send always runs", () => expect(shouldRunPreFlow(pf({}), "r", "x", new Set(["r"]))).toBe(true));
  it("session runs once per request", () => {
    const ran = new Set<string>();
    expect(shouldRunPreFlow(pf({ when: "session" }), "r", undefined, ran)).toBe(true);
    ran.add("r");
    expect(shouldRunPreFlow(pf({ when: "session" }), "r", undefined, ran)).toBe(false);
    expect(shouldRunPreFlow(pf({ when: "session" }), "other", undefined, ran)).toBe(true);
  });
  it("missing runs only while the variable has no value", () => {
    const p = pf({ when: "missing", variable: "token" });
    expect(shouldRunPreFlow(p, "r", undefined)).toBe(true);
    expect(shouldRunPreFlow(p, "r", "")).toBe(true);
    expect(shouldRunPreFlow(p, "r", "abc")).toBe(false);
    expect(shouldRunPreFlow(pf({ when: "missing" }), "r", "abc")).toBe(true);
  });
});
