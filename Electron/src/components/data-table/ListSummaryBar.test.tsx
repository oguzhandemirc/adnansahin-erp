// Liste altı toplamı: şerit sunucu `summary`sini basar, istemcide satır TOPLAMAZ.
// Kurucular backend sözleşmesinin aynasıdır (Teks-Erp test_list_summary ile eş).
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ListSummaryBar } from "./ListSummaryBar";
import {
  firstPageSummary,
  movementSummaryItems,
  sackStoreSummaryItems,
  sackSummaryItems,
  workOrderSummaryHint,
  workOrderSummaryItems,
} from "./list-summary-items";

const text = (items: { label?: string; value: number; unit?: string }[]) =>
  items.map((i) => `${i.label ? `${i.label} ` : ""}${i.value}${i.unit ? ` ${i.unit}` : ""}`);

describe("ListSummaryBar", () => {
  it("öğeleri gruplamasız sayı + birimle basar, başlık filtreyi söyler", () => {
    render(
      <ListSummaryBar
        items={[
          { key: "count", value: 1420, unit: "iş emri" },
          { key: "produced", label: "Çıkan", value: 818028.25, unit: "m" },
        ]}
        hint="Açıklama"
      />,
    );
    expect(screen.getByRole("status", { name: "Filtreye göre toplam" })).toBeTruthy();
    expect(screen.getByTestId("list-summary-count").textContent).toBe("1420 iş emri");
    // Binlik ayracı YOK (tr-TR "." metrede ondalık sanılır), tek ondalık virgülle.
    expect(screen.getByTestId("list-summary-produced").textContent).toBe("Çıkan 818028,3 m");
    expect(screen.getByRole("button", { name: "Açıklama" })).toBeTruthy();
  });

  it("öğe yoksa hiç çizilmez", () => {
    const { container } = render(<ListSummaryBar items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("boş liste (hepsi sıfır) şerit çizmez — '0 sevkiyat 0 çuval…' gürültüsü yok", () => {
    const { container } = render(
      <ListSummaryBar items={sackStoreSummaryItems({ shipmentCount: 0, sackCount: 0, rollCount: 0, totalQty: 0, totalKg: 0 })} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("devam öğesi önceki sayıya ' · ' ile bağlanır (Giren 2 top · 120 m)", () => {
    render(<ListSummaryBar items={movementSummaryItems({ count: 4, totalQty: 160, in: { count: 2, qty: 120 }, out: { count: 2, qty: 40 } })} />);
    expect(screen.getByTestId("list-summary-in").textContent).toBe("Giren 2 top");
    expect(screen.getByTestId("list-summary-inMeters").textContent).toBe("· 120 m");
  });
});

describe("firstPageSummary", () => {
  it("yalnız İLK sayfanın summary'sini okur (sonraki sayfalar toplanmaz)", () => {
    const data = { pages: [{ summary: { count: 7 } }, { summary: { count: 99 } }] };
    expect(firstPageSummary<{ count: number }>(data)).toEqual({ count: 7 });
  });
  it("eski backend (summary yok) → undefined, şerit çizilmez", () => {
    expect(firstPageSummary({ pages: [{ data: [] }] })).toBeUndefined();
    expect(firstPageSummary(undefined)).toBeUndefined();
  });
});

describe("kurucular", () => {
  const wo = { count: 3, targetMeters: 1500, withoutTarget: 1, producedMeters: 260, producedRolls: 4 };
  it("iş emri: hedef yalnız alan açık ve en az bir İE'de hedef varken", () => {
    expect(text(workOrderSummaryItems(wo, true))).toEqual(["3 iş emri", "Hedef 1500 m", "Çıkan 260 m", "4 top"]);
    expect(text(workOrderSummaryItems(wo, false))).toEqual(["3 iş emri", "Çıkan 260 m", "4 top"]);
    expect(text(workOrderSummaryItems({ ...wo, withoutTarget: 3, targetMeters: 0 }, true))).toEqual(["3 iş emri", "Çıkan 260 m", "4 top"]);
    expect(workOrderSummaryHint(wo, true)).toContain("1 iş emrinde hedef yok");
  });

  it("çuval: tartılmamış yalnız > 0 iken (uyarı tonunda), eşleşen yalnız içerik filtresinde", () => {
    const s = { sackCount: 3, rollCount: 3, totalQty: 29.5, totalKg: 29.5, unweighedCount: 1, matchRollCount: null, matchQty: null };
    const items = sackSummaryItems(s);
    expect(text(items)).toEqual(["3 çuval", "3 top", "29.5 m", "29.5 kg", "Tartılmamış 1 çuval"]);
    expect(items.find((i) => i.key === "unweighed")?.warn).toBe(true);
    expect(text(sackSummaryItems({ ...s, unweighedCount: 0 }))).not.toContain("Tartılmamış 0 çuval");
    expect(text(sackSummaryItems({ ...s, matchRollCount: 1, matchQty: 12.5 }))).toContain("Aranan içerik 1 top");
  });

  it("sevk kapısı: sevkiyat · çuval · top · metre · kg", () => {
    expect(text(sackStoreSummaryItems({ shipmentCount: 2, sackCount: 3, rollCount: 6, totalQty: 59, totalKg: 42 }))).toEqual([
      "2 sevkiyat", "3 çuval", "6 top", "59 m", "42 kg",
    ]);
  });

  it("depo hareketi: depo seçiliyken giren/çıkan, yönsüzde toplam", () => {
    const s = { count: 4, totalQty: 160, in: { count: 2, qty: 120 }, out: { count: 2, qty: 40 } };
    expect(text(movementSummaryItems(s))).toEqual(["Giren 2 top", "120 m", "Çıkan 2 top", "40 m"]);
    expect(text(movementSummaryItems({ ...s, in: null, out: null }))).toEqual(["4 hareket", "160 m"]);
  });
});
