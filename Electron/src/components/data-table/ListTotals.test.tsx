// Liste alt şeridi toplamı: tek biçim (binlik ayırıcı yok, ondalık virgül), boş parça basılmaz.
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ListTotals, rollStatsParts, totalsText } from "./ListTotals";

const flat = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, "");

describe("ListTotals", () => {
  it("parçaları programın sayı biçimiyle yazar; null/undefined parça düşer", () => {
    expect(
      totalsText([
        { value: 12, unit: "sevkiyat" },
        { value: undefined, unit: "top" },
        { value: 3400.55, unit: "m", digits: 1 },
        { value: null, unit: "kg" },
      ]),
    ).toBe("12 sevkiyat · 3400,6 m");
  });

  it("bileşen önek + parçaları basar; hiç parça yoksa hiçbir şey çizmez", () => {
    const { container, rerender } = render(
      <ListTotals label="Seçili" parts={[{ value: 2, unit: "top" }, { value: 140, unit: "m" }]} />,
    );
    expect(flat(screen.getByTestId("list-totals"))).toBe("Seçili:2top·140m");
    rerender(<ListTotals parts={[{ value: null, unit: "kg" }]} />);
    expect(container.innerHTML).toBe("");
  });

  it("rollStatsParts: /rolls/stats → top · metre; veri yoksa boş", () => {
    expect(totalsText(rollStatsParts({ totalCount: 3, totalQty: 52.5 }))).toBe("3 top · 52,5 m");
    expect(rollStatsParts(undefined)).toEqual([]);
  });
});
