import { describe, expect, it } from "vitest";
import { summarizeSacks, type TotalsEntry } from "./filteredTotals";

const roll = (currentQty: number, returned = false) => ({
  currentQty,
  returned: returned
    ? { returnId: "r", returnedAt: "2026-12-01T10:00:00Z", reasonName: null, reasonColor: null }
    : null,
});

function sack(id: string, weightKg: number | null, qtys: number[], returnedIdx: number[] = []) {
  const rolls = qtys.map((q, i) => roll(q, returnedIdx.includes(i)));
  return { id, weightKg, rolls };
}

describe("summarizeSacks — sevkiyat detayında görünen kümenin toplamı", () => {
  const a = sack("a", 61.5, [40, 30.2, 20]);
  const b = sack("b", null, [50]);
  const c = sack("c", 80, [10.1, 10.2], [1]);

  it("filtre yokken bütün çuvalları ve topları brüt toplar", () => {
    const entries: TotalsEntry[] = [a, b, c].map((s) => ({ sack: s, rolls: s.rolls }));
    expect(summarizeSacks(entries)).toEqual({
      sackCount: 3,
      rollCount: 6,
      meters: 160.5,
      kg: 141.5,
      untaredSacks: 1,
      partialSacks: 0,
      returnedCount: 1,
      returnedMeters: 10.2,
    });
  });

  it("filtrelenmiş kümede yalnız eşleşen topların metresi ve sayısı girer", () => {
    const entries: TotalsEntry[] = [
      { sack: a, rolls: [a.rolls[0]!] },
      { sack: c, rolls: c.rolls },
    ];
    const t = summarizeSacks(entries);
    expect(t.sackCount).toBe(2);
    expect(t.rollCount).toBe(3);
    expect(t.meters).toBe(60.3);
    // kg çuval başına tek tartıdır: kısmi çuvalın TAM ağırlığı girer ve ayrıca sayılır
    expect(t.kg).toBe(141.5);
    expect(t.partialSacks).toBe(1);
    expect(t.untaredSacks).toBe(0);
  });

  it("iade alınan top brütün içindedir (metreden düşülmez)", () => {
    const t = summarizeSacks([{ sack: c, rolls: c.rolls }]);
    expect(t.meters).toBe(20.3);
    expect(t.returnedCount).toBe(1);
    expect(t.returnedMeters).toBe(10.2);
  });

  it("boş küme sıfır döner", () => {
    expect(summarizeSacks([])).toMatchObject({ sackCount: 0, rollCount: 0, meters: 0, kg: 0 });
  });

  it("API'den metin gelen ondalıkları sayıya çevirir", () => {
    const s = {
      id: "s",
      weightKg: "12.5" as unknown as number,
      rolls: [{ currentQty: "3.25" as unknown as number, returned: null }],
    };
    expect(summarizeSacks([{ sack: s, rolls: s.rolls }])).toMatchObject({ meters: 3.25, kg: 12.5 });
  });
});
