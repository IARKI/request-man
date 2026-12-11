import { beforeEach, describe, expect, it } from "vitest";
import { applyRequestEnvs, useRequestEnvStore } from "./requestEnvStore";
import { useEnvStore } from "./envStore";
import { useSettingsStore } from "./settingsStore";
import { useRequestStore } from "./requestStore";

const env = (id: string) => ({ id, name: id, color: "#000", variables: [] });
beforeEach(() => {
  useEnvStore.setState({ collections: [{ id: "c", name: "C", mode: "many", environments: [env("a"), env("b")] }], selected: [] });
  useRequestEnvStore.setState({ byRequest: {}, loaded: true });
  useSettingsStore.setState({ envPerRequest: true });
});

describe("environments per request", () => {
  it("remembers the selection for the active request and restores it", () => {
    const first = useRequestStore.getState().activeId;
    useEnvStore.setState({ selected: ["a"] });
    expect(useRequestEnvStore.getState().byRequest[first]).toEqual(["a"]);
    useEnvStore.setState({ selected: ["b"] });
    applyRequestEnvs(first);
    expect(useEnvStore.getState().selected).toEqual(["b"]);
  });
  it("keeps the current selection for a request with none saved", () => {
    useEnvStore.setState({ selected: ["a"] });
    applyRequestEnvs("never-seen");
    expect(useEnvStore.getState().selected).toEqual(["a"]);
  });
  it("does nothing when the setting is off", () => {
    useSettingsStore.setState({ envPerRequest: false });
    useEnvStore.setState({ selected: ["a"] });
    useRequestEnvStore.setState({ byRequest: { x: ["b"] } });
    applyRequestEnvs("x");
    expect(useEnvStore.getState().selected).toEqual(["a"]);
  });
  it("ignores environments that no longer exist", () => {
    useRequestEnvStore.setState({ byRequest: { x: ["gone", "b"] } });
    applyRequestEnvs("x");
    expect(useEnvStore.getState().selected).toEqual(["b"]);
  });
});
