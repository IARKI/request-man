import { beforeEach, describe, expect, it } from "vitest";
import { useEnvStore } from "./envStore";

describe("duplicateEnvironment", () => {
  beforeEach(() => {
    useEnvStore.setState({
      collections: [
        {
          id: "c",
          name: "Stage",
          mode: "many",
          environments: [
            { id: "a", name: "Dev", color: "#111", variables: [{ key: "k", value: "v", secret: true }] },
            { id: "b", name: "Prod", color: "#222", variables: [] },
          ],
        },
      ],
      combos: [],
      selected: [],
    });
  });

  it("adds a copy right after the original, named with Copy at the end", () => {
    const id = useEnvStore.getState().duplicateEnvironment("a")!;
    const envs = useEnvStore.getState().collections[0].environments;
    expect(envs.map((e) => e.name)).toEqual(["Dev", "Dev Copy", "Prod"]);
    expect(envs[1]).toMatchObject({ id, color: "#111", variables: [{ key: "k", value: "v", secret: true }] });
    expect(id).not.toBe("a");
  });

  it("the copy is independent of the original", () => {
    const id = useEnvStore.getState().duplicateEnvironment("a")!;
    useEnvStore.getState().setVariables(id, []);
    expect(useEnvStore.getState().collections[0].environments[0].variables).toHaveLength(1);
  });

  it("copying a copy keeps adding Copy, and an unknown id does nothing", () => {
    const id = useEnvStore.getState().duplicateEnvironment("a")!;
    useEnvStore.getState().duplicateEnvironment(id);
    expect(useEnvStore.getState().collections[0].environments.map((e) => e.name)).toEqual(["Dev", "Dev Copy", "Dev Copy Copy", "Prod"]);
    expect(useEnvStore.getState().duplicateEnvironment("nope")).toBeNull();
  });
});
