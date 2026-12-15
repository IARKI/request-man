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
