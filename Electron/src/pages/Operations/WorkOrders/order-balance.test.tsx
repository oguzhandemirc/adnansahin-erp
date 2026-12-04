// =============================================================================
// Sipariş ↔ iş emri: ana sayı BAKİYE + tek siparişte örtük tam pay (2026-11-29)
// =============================================================================
//  • Sipariş Bağla tablosu: büyük sayı AÇIK metre, altında "istendi · sevk"; KG büyük sayı "—", altında "N istendi · metre dışı"
//  • İş emri listesi "Sipariş": açık / istenen (yalnız metre kalemleri), metre dışı kalem işareti + baloncuk
//  • "Paylaştırılan": çok bağ + metre yok → sönük "paylaştırılmadı"; tek bağ örtük pay sunucudan
//  • Sütun açıklamaları (`meta.description`) ve varsayılan görünürlük geçişi
// =============================================================================
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LinkableLinesTable } from "./LinkableLinesTable";
import { OrderedCell, orderedExportText } from "./OrderedCell";
import { ALLOCATION_COLUMN_ID, WO_LEGACY_HIDDEN_COLUMNS, workOrderColumns } from "./columns";
import { implicitAllocationOf, UNALLOCATED_TEXT, unmeasuredNote, woAllocationParts, woOrderedParts } from "./order-allocation";
import type { LinkableOrderLine, OrderAllocationSummary, WorkOrder } from "./types";

const line = (p: Partial<LinkableOrderLine>): LinkableOrderLine => ({
  id: "l1",
  orderId: "o1",
  orderNumber: "SIP-1",
  customerName: "Firma",
  itemId: "i1",
  itemName: "Patos",
  colorId: null,
  colorName: null,
  width: null,
  quantity: 1000,
  shippedQty: 350,
  openQty: 650,
  measured: true,
  deadline: null,
  warnings: [],
  ...p,
});

describe("Sipariş Bağla — satırın büyük sayısı açık metre", () => {
  it("1000 istendi, 350 sevk → büyük 650 m, altında '1000 istendi · 350 sevk'", () => {
    render(<LinkableLinesTable lines={[line({})]} selected={new Set()} qty={{}} onQty={() => {}} />);
    expect(screen.getByText("650 m")).toBeInTheDocument();
    expect(screen.getByText("1000 istendi · 350 sevk")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Açık metre" })).toBeInTheDocument();
  });
  it("metre ölçülmeyen kalem → büyük sayı '—', altında '600 istendi · metre dışı'", () => {
    render(
      <LinkableLinesTable lines={[line({ quantity: 600, openQty: null, measured: false })]} selected={new Set()} qty={{}} onQty={() => {}} />,
    );
    expect(screen.getByText("600 istendi · metre dışı")).toBeInTheDocument();
    expect(screen.queryByText("600")).not.toBeInTheDocument();
    expect(screen.queryByText(/sevk/)).not.toBeInTheDocument();
  });
});

const wo = (p: Partial<WorkOrder>): WorkOrder => ({ id: "w1", type: "ORDER_PRODUCTION", ...p }) as WorkOrder;

describe("İş emri listesi 'Sipariş' — gönderilen / istenen (2026-12-04)", () => {
  it("gönderilen / istenen, yalnız metre kalemleri; eski orderMeters (4600) okunmaz", () => {
    const w = wo({ orderedMeters: 4600, orderedOpenMeters: 3000, orderedShippedMeters: 1000, orderedMeasuredMeters: 4000, orderedUnmeasuredLines: 1 });
    expect(woOrderedParts(w)).toEqual({ shipped: 1000, requested: 4000, open: 3000, unmeasured: 1 });
    expect(orderedExportText(w)).toBe("1000 / 4000 m (+1 metre dışı kalem)");
  });
  it("gönderilen gelmeyen sunucu → istenen − açık'tan türer", () => {
    expect(woOrderedParts(wo({ orderedOpenMeters: 650, orderedMeasuredMeters: 1000, orderedUnmeasuredLines: 0 }))).toEqual({ shipped: 350, requested: 1000, open: 650, unmeasured: 0 });
  });
  it("çok eski sunucu (yalnız orderedMeters) → yalnız istenen, baloncuk yok", () => {
    expect(woOrderedParts(wo({ orderedMeters: 352 }))).toEqual({ shipped: null, requested: 352, open: null, unmeasured: 0 });
    expect(orderedExportText(wo({ orderedMeters: 352 }))).toBe("352 m");
    expect(woOrderedParts(wo({ orderedMeters: 0 }))).toBeNull();
  });
  it("stok iş emri (bağsız) → '—'", () => {
    expect(woOrderedParts(wo({ orderedMeters: 0, orderedOpenMeters: 0, orderedMeasuredMeters: 0, orderedUnmeasuredLines: 0 }))).toBeNull();
  });
  it("metre dışı kalem işareti klavyeyle odaklanınca baloncuk açar", async () => {
    render(<OrderedCell wo={wo({ orderedOpenMeters: 0, orderedShippedMeters: 0, orderedMeasuredMeters: 0, orderedUnmeasuredLines: 2 })} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    await userEvent.setup().tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(unmeasuredNote(2));
  });
});

const alloc = (allocated: number, basis: number | null, implicit = false): OrderAllocationSummary => ({
  basis,
  basisKind: basis == null ? "NONE" : "INPUT",
  allocated,
  remaining: basis == null ? null : basis - allocated,
  implicit,
});
const links = (n: number) => Array.from({ length: n }, (_, i) => ({ orderLineId: `l${i}`, allocatedQty: 0 })) as unknown as WorkOrder["orderLinks"];

describe("'Paylaştırılan' — örtük pay ve 'paylaştırılmadı'", () => {
  it("çok bağ + metre yok → sönük 'paylaştırılmadı' (0 / 352 değil)", () => {
    const p = woAllocationParts(wo({ allocation: alloc(0, 352), orderLinks: links(2) }));
    expect(p).toEqual({ text: UNALLOCATED_TEXT, fill: "empty", unallocated: true });
  });
  it("tek bağ, sunucu örtük pay (implicit) → '352 / 352' tamamı", () => {
    expect(woAllocationParts(wo({ allocation: alloc(352, 352, true), orderLinks: links(1) }))).toEqual({ text: "352 / 352", fill: "full" });
  });
  it("implicitAllocationOf: yalnız sunucu `implicit` + tek bağ", () => {
    expect(implicitAllocationOf(wo({ allocation: alloc(352, 352, true), orderLinks: links(1) }))).toEqual({ orderLineId: "l0", qty: 352 });
    expect(implicitAllocationOf(wo({ allocation: alloc(352, 352, false), orderLinks: links(1) }))).toBeNull();
    expect(implicitAllocationOf(wo({ allocation: alloc(0, 352), orderLinks: links(2) }))).toBeNull();
  });
});

describe("İş emri listesi sütunları — açıklama ve varsayılan", () => {
  it("anlamı kendiliğinden belli olmayan her sütunun örnekli açıklaması var", () => {
    const need = ["batches", "type", "customer", "fasonFirms", "progress", "ordered", ALLOCATION_COLUMN_ID, "targetQuantity", "plannedEndDate", "status"];
    for (const id of need) {
      const c = workOrderColumns.find((x) => (x.id ?? (x as { accessorKey?: string }).accessorKey) === id)!;
      expect(c.meta?.description, id).toMatch(/Örnek:/);
    }
    const p = workOrderColumns.find((x) => x.id === ALLOCATION_COLUMN_ID)!;
    expect(p.meta?.description).toBe("Bu iş emrindeki kumaşın kaç metresi bağlı siparişe ayrıldı. Örnek: 351 / 351 = 351 metrenin tamamı ayrıldı.");
  });
  it("'Paylaştırılan' varsayılanı kapalıdan açığa çevrildi (eski saklı `false` geçişte düşer)", () => {
    expect(WO_LEGACY_HIDDEN_COLUMNS).toEqual([ALLOCATION_COLUMN_ID]);
  });
});
