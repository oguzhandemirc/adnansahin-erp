// =============================================================================
// BEKÇİ — SEVKİYAT DETAYI FİLTRE TOPLAMI (alt şerit)
// =============================================================================
// ⭐ NEDEN VAR (2026-12-04 kullanıcı şikâyeti): sevk edilmiş sevkiyatın içinde
//    filtre yapılınca altta filtrelenmiş kümenin toplamı (top · m · kg) yoktu,
//    yalnız "16/82 çuval · 78/458 top" sayacı vardı.
// ⭐ ÖLÇÜLEN: (1) hook'un `totals`ı FİLTRELENMİŞ kümeden, `allTotals`ı bütün
//    sevkiyattan doğar; filtre yokken ikisi aynıdır; (2) şerit filtre yokken
//    "Toplam", filtre varken "Filtre toplamı" + "eşleşen / toplam" yazar ve kısmi
//    çuvalı söyler.
// NEGATİF SONDA (koşuldu, kırmızı görüldü): hook'ta `totals` `d.sacks`tan
//    kurulunca (1) kırmızı; şeritte `isFiltering` dalı kaldırılınca (2) kırmızı.
// =============================================================================
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ShipmentDetail } from "../types";
import { useShipmentDetailFilter } from "./useShipmentDetailFilter";
import { ShipmentDetailTotalsBar } from "./ShipmentDetailTotalsBar";
import { summarizeSacks } from "./filteredTotals";

const item = (id: string, name: string) => ({ id, code: id.toUpperCase(), name });
const roll = (id: string, it: ReturnType<typeof item>, qty: number) => ({
  id,
  barcode: `B-${id}`,
  item: it,
  color: null,
  width: 150,
  currentQty: qty,
  qualityGrade: "1",
  returned: null,
});

const KREP = item("krep", "KREP");
const SIFON = item("sifon", "ŞİFON");

function detail(): ShipmentDetail {
  const sacks = [
    { id: "s1", sackNo: "CV1", seq: 1, weightKg: 40, rolls: [roll("r1", KREP, 100), roll("r2", SIFON, 50)] },
    { id: "s2", sackNo: "CV2", seq: 2, weightKg: 30, rolls: [roll("r3", KREP, 70.5)] },
    { id: "s3", sackNo: "CV3", seq: 3, weightKg: null, rolls: [roll("r4", SIFON, 20)] },
  ].map((s) => ({
    ...s,
    swatches: [],
    productSummary: [],
    rollCount: s.rolls.length,
    returnedCount: 0,
    returnedQty: 0,
    swatchCount: 0,
  }));
  return {
    id: "sh1",
    shipmentNo: "SVK1",
    status: "DISPATCHED",
    sacks,
    summary: {
      rollCount: 4,
      swatchCount: 0,
      totalMeters: 240.5,
      sackCount: 3,
      totalKg: 70,
      returnedCount: 0,
      returnedMeters: 0,
    },
  } as unknown as ShipmentDetail;
}

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

describe("useShipmentDetailFilter — toplamlar", () => {
  it("① filtre yokken totals = allTotals = sunucu özeti", () => {
    const { result } = renderHook(() => useShipmentDetailFilter(detail()), { wrapper });
    expect(result.current.isFiltering).toBe(false);
    expect(result.current.totals).toEqual(result.current.allTotals);
    expect(result.current.allTotals).toMatchObject({
      sackCount: 3,
      rollCount: 4,
      meters: 240.5,
      kg: 70,
      untaredSacks: 1,
    });
  });

  it("① kumaş filtresi totals'ı yalnız eşleşen toplardan kurar, allTotals değişmez", () => {
    const d = detail();
    const { result } = renderHook(() => useShipmentDetailFilter(d), { wrapper });
    act(() => result.current.toggleItem("krep"));
    expect(result.current.totals).toMatchObject({
      sackCount: 2,
      rollCount: 2,
      meters: 170.5,
      kg: 70,
      partialSacks: 1,
    });
    expect(result.current.allTotals.meters).toBe(240.5);
  });

  it("① metin araması da aynı kümeyi süzer", () => {
    const d = detail();
    const { result } = renderHook(() => useShipmentDetailFilter(d), { wrapper });
    act(() => result.current.setQ("şifon"));
    expect(result.current.totals).toMatchObject({
      sackCount: 2,
      rollCount: 2,
      meters: 70,
      kg: 40,
      untaredSacks: 1,
      partialSacks: 1,
    });
  });
});

describe("ShipmentDetailTotalsBar", () => {
  const all = summarizeSacks(detail().sacks.map((sack) => ({ sack, rolls: sack.rolls })));

  it("② filtre yokken 'Toplam' ve tek sayı", () => {
    render(<ShipmentDetailTotalsBar totals={all} all={all} isFiltering={false} />);
    const bar = screen.getByRole("status");
    expect(bar).toHaveAccessibleName("Sevkiyat toplamı");
    expect(bar).toHaveTextContent("Toplam");
    expect(bar).toHaveTextContent("240,5");
    expect(bar).not.toHaveTextContent("/");
    expect(bar).toHaveTextContent("1 çuval tartılmadı");
  });

  it("② filtre varken 'Filtre toplamı', eşleşen / toplam ve kısmi çuval notu", () => {
    const d = detail();
    const filtered = summarizeSacks([
      { sack: d.sacks[0]!, rolls: [d.sacks[0]!.rolls[0]!] },
      { sack: d.sacks[1]!, rolls: d.sacks[1]!.rolls },
    ]);
    render(<ShipmentDetailTotalsBar totals={filtered} all={all} isFiltering />);
    const bar = screen.getByRole("status");
    expect(bar).toHaveAccessibleName("Filtrelenmiş toplam");
    expect(bar).toHaveTextContent("Filtre toplamı");
    expect(bar).toHaveTextContent("170,5 / 240,5");
    expect(bar).toHaveTextContent("2 / 3");
    expect(bar).toHaveTextContent("1 çuval kısmi");
  });
});
