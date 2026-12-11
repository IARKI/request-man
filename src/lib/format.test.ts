import { describe, expect, it } from "vitest";
import { dayLabel, groupByDay } from "./format";

const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();

describe("dayLabel / groupByDay", () => {
  const now = noon(2026, 11, 11);
  it("labels today and yesterday", () => {
    expect(dayLabel(noon(2026, 11, 11) - 3_600_000, now)).toBe("Today");
    expect(dayLabel(noon(2026, 11, 10), now)).toBe("Yesterday");
  });
  it("groups consecutive entries by day", () => {
    const g = groupByDay([{ at: noon(2026, 11, 11) }, { at: noon(2026, 11, 11) - 1000 }, { at: noon(2026, 11, 10) }], now);
    expect(g.map((x) => [x.label, x.items.length])).toEqual([["Today", 2], ["Yesterday", 1]]);
  });
});
