import { describe, expect, it } from "vitest";
import { suggest } from "./scriptCompletions";

const at = (text: string, phase: "pre" | "post" = "pre") => suggest(text, text.length, phase);
const labels = (text: string, phase: "pre" | "post" = "pre") => at(text, phase)?.items.map((i) => i.label);

describe("suggest", () => {
  it("offers rm members after rm.", () => {
    expect(labels("rm.")).toEqual(expect.arrayContaining(["request", "variables", "env", "log", "uuid", "resolve"]));
  });
  it("hides response members in a pre-request script", () => {
    expect(labels("rm.")).not.toContain("response");
    expect(labels("rm.", "post")).toContain("response");
    expect(labels("rm.response.", "post")).toEqual(expect.arrayContaining(["status", "json", "headers"]));
    expect(labels("rm.response.", "pre")).toBeUndefined();
  });
  it("filters by what is typed, ignoring case", () => {
    expect(labels("rm.request.he")).toEqual(["headers"]);
    expect(labels("rm.REQ")).toEqual(["request"]);
  });
  it("walks nested paths", () => {
    expect(labels("rm.request.headers.")).toEqual(["get", "set", "remove", "has", "all"]);
    expect(labels("  rm.env.s")).toEqual(["set"]);
  });
  it("suggests globals and keywords for a bare word", () => {
    expect(labels("co")).toEqual(["console", "const", "continue"]);
    expect(labels("r")).toEqual(expect.arrayContaining(["rm", "return"]));
  });
  it("puts the caret between the brackets for methods with arguments", () => {
    const set = at("rm.variables.se")!.items[0];
    expect(set.insert).toBe("set()");
    expect(set.back).toBe(1);
    const uuid = at("rm.uu")!.items[0];
    expect(uuid.insert).toBe("uuid()");
    expect(uuid.back).toBe(0);
  });
  it("stays quiet in strings, comments, unknown objects and after a complete word", () => {
    expect(at('rm.log("rm.')).toBeNull();
    expect(at("// rm.")).toBeNull();
    expect(at("foo.")).toBeNull();
    expect(at("rm.request.json().")).toBeNull();
    expect(at("rm.uuid")).toBeNull();
    expect(at("")).toBeNull();
    expect(at("1")).toBeNull();
  });
  it("works again after a string or comment has ended", () => {
    expect(labels('rm.log("a"); rm.')).toContain("request");
    expect(labels("/* x */ rm.")).toContain("request");
  });
  it("reports where the typed word starts", () => {
    expect(at("a = rm.request.me")!.from).toBe(15);
  });
});
