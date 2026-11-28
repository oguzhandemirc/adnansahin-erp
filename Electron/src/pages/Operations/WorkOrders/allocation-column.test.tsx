// =============================================================================
// İş emri listesi "Paylaştırılan" sütunu (2026-11-28) — siparişlere paylaştırılan / iş emri metresi
// =============================================================================
// Liste satırının `allocation`ı detaydaki özetle AYNI (sunucu `summarizeAllocations`);
// panel toplamaz. Sütun VARSAYILAN KAPALI, sıralama yok.
// =============================================================================
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { ALLOCATION_COLUMN_ID, workOrderColumns } from "./columns";
import { WO_ALLOCATION_TITLE, woAllocationParts } from "./order-allocation";
import type { OrderAllocationSummary, WorkOrder } from "./types";

const alloc = (allocated: number, basis: number | null, basisKind: OrderAllocationSummary["basisKind"] = "INPUT"): OrderAllocationSummary => ({
  basis,
  basisKind: basis == null ? "NONE" : basisKind,
  allocated,
  remaining: basis == null ? null : basis - allocated,
});

const wo = (p: Partial<WorkOrder>): WorkOrder => ({ id: "w1", type: "ORDER_PRODUCTION", ...p }) as WorkOrder;

describe("woAllocationParts — sunucu özetinden metin", () => {
  it("'300 / 477', kısmi", () => {
    expect(woAllocationParts(wo({ allocation: alloc(300, 477) }))).toEqual({ text: "300 / 477", fill: "partial" });
  });
  it("tavan yok → payda '—'", () => {
    expect(woAllocationParts(wo({ allocation: alloc(120, null) }))?.text).toBe("120 / —");
  });
  it("tamamı yeşil · tavan düştüyse (top çıkarıldı) aşım amber", () => {
    expect(woAllocationParts(wo({ allocation: alloc(477, 477) }))?.fill).toBe("full");
    expect(woAllocationParts(wo({ allocation: alloc(500, 477) }))?.fill).toBe("over");
  });
  it("siparişe bağlı ama paylaştırılmamış → '0 / 477' soluk", () => {
    expect(woAllocationParts(wo({ allocation: alloc(0, 477) }))).toEqual({ text: "0 / 477", fill: "empty" });
  });
  it("stok iş emri (paylaştırma yok) ve eski sunucu (alan yok) → null", () => {
    expect(woAllocationParts(wo({ type: "STOCK_PRODUCTION", allocation: alloc(0, 1000, "TARGET") }))).toBeNull();
    expect(woAllocationParts(wo({ allocation: undefined }))).toBeNull();
  });
});

describe("liste 'Paylaştırılan' sütunu", () => {
  const col = workOrderColumns.find((c) => c.id === ALLOCATION_COLUMN_ID)!;

  it("'Sipariş' sütununun hemen yanında; seçicide adı var; sıralanmaz", () => {
    const ids = workOrderColumns.map((c) => c.id ?? (c as { accessorKey?: string }).accessorKey);
    expect(ids.indexOf(ALLOCATION_COLUMN_ID)).toBe(ids.indexOf("ordered") + 1);
    expect((col.meta as { label?: string }).label).toBe("Paylaştırılan");
    expect(col.enableSorting).toBe(false);
  });

  it("Excel değeri hücre metniyle aynı", () => {
    const exportValue = (col.meta as { exportValue: (w: WorkOrder) => string }).exportValue;
    expect(exportValue(wo({ allocation: alloc(300, 477) }))).toBe("300 / 477");
    expect(exportValue(wo({ type: "STOCK_PRODUCTION" }))).toBe("—");
  });

  it("hücre ipucu taşır ve tonu uygular", () => {
    const cell = col.cell as (ctx: { row: { original: WorkOrder } }) => React.ReactNode;
    const { container } = render(<>{cell({ row: { original: wo({ allocation: alloc(500, 477) }) } })}</>);
    const span = container.querySelector("span")!;
    expect(span.textContent).toBe("500 / 477");
    expect(span.getAttribute("title")).toBe(WO_ALLOCATION_TITLE);
    expect(span.className).toContain("text-warning");
  });
});
