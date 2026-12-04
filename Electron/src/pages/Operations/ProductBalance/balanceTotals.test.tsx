// Kumaş Dengesi alt toplamı:
//   §1 Talep/Depo/Üretimde/Üretilecek grup başına BİR kez toplanır (çok enli grup iki kez sayılmaz)
//   §2 Ham toplanmaz: renksiz ham iki renk grubuna joker sayılır → toplam satırında "—"
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { balanceTotals } from "./balanceTotals";
import { BalanceTotalsRow } from "./BalanceTotalsRow";
import type { BalanceGroup, BalanceSpecRow } from "./types";

const spec = (key: string, n: Partial<BalanceSpecRow>): BalanceSpecRow => ({
  key, itemId: "i1", itemName: "PATOS", colorId: null, colorName: null, colorHex: null, width: 180,
  talep: 0, depo: 0, uretimde: 0, uretilecek: 0, lines: [], wos: [], ...n,
});

// Grup başlığı = en satırlarının toplamı (backend `production-balance.service` §5).
const group = (key: string, colorId: string, specs: BalanceSpecRow[], ham: number): BalanceGroup => ({
  key, itemId: "i1", itemName: "PATOS", colorId, colorName: colorId, colorHex: null,
  talep: specs.reduce((a, s) => a + s.talep, 0),
  depo: specs.reduce((a, s) => a + s.depo, 0),
  uretimde: specs.reduce((a, s) => a + s.uretimde, 0),
  uretilecek: specs.reduce((a, s) => a + s.uretilecek, 0),
  ham, yariMamul: 0, malzemeAcigi: 0, specs,
});

// Mavi iki enli; 500 m renksiz ham iki renk grubunda da görünür (joker).
const MAVI = group("i1|mavi", "mavi", [
  spec("a", { width: 180, talep: 1000, depo: 200, uretimde: 300, uretilecek: 500 }),
  spec("b", { width: 200, talep: 400, depo: 0, uretimde: 0, uretilecek: 400 }),
], 500);
const KIRMIZI = group("i1|kirmizi", "kirmizi", [
  spec("c", { talep: 250, depo: 250, uretimde: 0, uretilecek: 0 }),
], 500);

describe("Kumaş Dengesi toplamı", () => {
  it("§1 grup başına bir kez: 1400+250 talep, 200+250 depo, 300 üretimde, 900 üretilecek", () => {
    expect(balanceTotals([MAVI, KIRMIZI])).toEqual({ groupCount: 2, talep: 1650, depo: 450, uretimde: 300, uretilecek: 900 });
  });

  it("§1 boş/filtrelenmiş küme: sıfır", () => {
    expect(balanceTotals([])).toEqual({ groupCount: 0, talep: 0, depo: 0, uretimde: 0, uretilecek: 0 });
  });

  it("§2 ham toplam nesnesinde yok; satırda '—' (1000 m sahte ham yazılmaz)", () => {
    const t = balanceTotals([MAVI, KIRMIZI]);
    expect("ham" in t).toBe(false);
    render(<table><BalanceTotalsRow t={t} /></table>);
    const cells = [...screen.getByTestId("balance-totals").querySelectorAll("td")].map((c) => c.textContent);
    expect(cells).toEqual(["Toplam · 2 kumaş", "", "1650", "450", "300", "—", "900 m", ""]);
    expect(screen.getByTestId("balance-totals").textContent).not.toContain("1000");
  });
});
