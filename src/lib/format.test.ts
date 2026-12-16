import { describe, expect, it } from "vitest";
import { dayLabel, groupByDay, prettyXml } from "./format";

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

describe("prettyXml", () => {
  it("puts one element per line and keeps text as typed", () => {
    expect(prettyXml('<?xml version="1.0"?><a><!-- c --><b x="1>2">  hi  </b><c><d/></c><e></e></a>')).toBe(
      '<?xml version="1.0"?>\n<a>\n  <!-- c -->\n  <b x="1>2">  hi  </b>\n  <c>\n    <d/>\n  </c>\n  <e></e>\n</a>',
    );
  });
  it("re-indents, and running it again changes nothing", () => {
    const once = prettyXml("<a>\n      <b>\n<c>{{id}}</c></b>\n</a>");
    expect(once).toBe("<a>\n  <b>\n    <c>{{id}}</c>\n  </b>\n</a>");
    expect(prettyXml(once)).toBe(once);
  });
  it("leaves mixed content, CDATA and preserved space alone", () => {
    for (const s of ["<p>one <b>two</b> three</p>", "<a><![CDATA[ <x> ]]></a>", '<a xml:space="preserve"> <b/> </a>']) expect(prettyXml(s)).toBe(s);
  });
  it("returns broken XML unchanged", () => {
    for (const s of ["<a><b></a>", "<a>", "text", ""]) expect(prettyXml(s)).toBe(s);
  });
});
