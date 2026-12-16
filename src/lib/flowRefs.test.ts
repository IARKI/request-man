import { describe, expect, it } from "vitest";
import { flowKnows, flowOptions } from "../components/VarInput";

describe("flow reference completion", () => {
  const refs = { steps: ["login", "get_user"], vars: [{ name: "token", by: "Set token" }] };
  const names = (q: string) => flowOptions(q, refs).map((o) => o.name);
  it("offers steps, prev and block variables first", () => {
    expect(names("")).toEqual(["steps.login.", "steps.get_user.", "prev.", "token"]);
    expect(names("steps.g")).toEqual(["steps.get_user."]);
  });
  it("offers the fields of a step", () => {
    expect(names("steps.login.")).toContain("steps.login.body.");
    expect(names("steps.login.he")).toEqual(["steps.login.header."]);
    expect(names("prev.st")).toEqual(["prev.status"]);
    expect(names("steps.nope.")).toEqual([]);
  });
  it("recognises references the flow can fill in", () => {
    expect(flowKnows("steps.login.body.token", refs)).toBe(true);
    expect(flowKnows("steps.other.status", refs)).toBe(false);
    expect(flowKnows("prev.status", refs)).toBe(true);
    expect(flowKnows("token", refs)).toBe(true);
    expect(flowKnows("steps.login.status", undefined)).toBe(false);
  });
});

describe("step reference without steps.", () => {
  it("is an error that says what to write", async () => {
    const { newFlow, newRequestBlock, newSetVarBlock, newFinalBlock } = await import("./flowModel");
    const { validateFlow } = await import("./flowValidate");
    const req = newRequestBlock("auth", { x: 0, y: 0 });
    (req.source as { kind: string; requestId?: string }).kind = "linked";
    const set = newSetVarBlock("Set", { x: 0, y: 0 });
    set.assignments = [{ key: "token", value: "{{auth.body.response.token}}" }];
    const fin = newFinalBlock("Done", "success", { x: 0, y: 0 });
    req.next = set.id;
    set.next = fin.id;
    const issues = validateFlow({ ...newFlow("F"), start: req.id, blocks: [req, set, fin] }, { getRequest: () => undefined });
    expect(issues.some((i) => i.level === "error" && i.message.includes("{{steps.auth.body.response.token}}"))).toBe(true);
  });
});
