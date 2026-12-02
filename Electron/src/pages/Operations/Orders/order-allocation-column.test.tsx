// =============================================================================
// Sipariş listesi "İş emrine bağlanan" sütunu (2026-11-28 "Bağlanan" adıyla doğdu, 2026-12-02 yeniden adlandı) — iş emirlerine bağlanan / metre toplamı
// =============================================================================
// İki sayı SUNUCUDAN (`allocatedMeters` · `measuredMeters`; 2026-11-29'dan beri örtük tam pay dahil);
// panel toplamaz. Sütun 2026-11-29'dan beri VARSAYILAN AÇIK; sıralama yok. Hücre ve Excel aynı metin.
// =============================================================================
import { describe, it, expect } from "vitest";
import { render, renderHook } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { allocationFill } from "@/lib/allocation-fill";
import { ALLOCATED_COLUMN_ID, AllocationCell, buildOrderColumns, ORDER_DEFAULT_VISIBILITY, ORDER_LEGACY_HIDDEN_COLUMNS } from "./columns";
import { ORDER_ALLOCATION_TITLE, orderAllocationParts, orderAllocationText } from "./order-cell-text";
import type { Order } from "./types";

const order = (p: Partial<Order> = {}): Order =>
  ({
    id: "o1",
    orderNumber: "SP-001",
    customerId: "m1",
    branchId: null,
    currency: "TRY",
    totalAmount: null,
    status: "APPROVED",
    shippedQty: 0,
    orderDate: "2026-11-01T09:00:00.000Z",
    deadline: null,
    lines: [],
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...p,
  }) as Order;

describe("orderAllocationParts — sunucu sayılarından metin", () => {
  it("kısmi: '120 / 500', ton düz", () => {
    expect(orderAllocationParts(order({ allocatedMeters: 120, measuredMeters: 500 }))).toEqual({ text: "120 / 500", fill: "partial" });
  });
  it("binlik ve ondalık sevk/metre sütunuyla aynı biçim", () => {
    expect(orderAllocationText(order({ allocatedMeters: 1200.5, measuredMeters: 2400 }))).toBe("1.200,5 / 2.400");
  });
  it("tamamı → yeşil, aşım → amber, hiç → soluk", () => {
    expect(orderAllocationParts(order({ allocatedMeters: 500, measuredMeters: 500 }))?.fill).toBe("full");
    expect(orderAllocationParts(order({ allocatedMeters: 600, measuredMeters: 500 }))?.fill).toBe("over");
    expect(orderAllocationParts(order({ allocatedMeters: 0, measuredMeters: 500 }))).toEqual({ text: "0 / 500", fill: "empty" });
  });
  it("metre birimli kalem yok (payda null) ya da eski sunucu (alan yok) → '—'", () => {
    expect(orderAllocationText(order({ allocatedMeters: 0, measuredMeters: null }))).toBe("—");
    expect(orderAllocationText(order())).toBe("—");
  });
  it("doluluk kuralı kesir gürültüsünü yutar", () => {
    expect(allocationFill(499.9999, 500)).toBe("full");
    expect(allocationFill(500.0001, 500)).toBe("full");
    expect(allocationFill(300, null)).toBe("open");
  });
});

function tableOf(rows: Order[], visibility: Record<string, boolean> = { ...ORDER_DEFAULT_VISIBILITY }) {
  return renderHook(() =>
    useReactTable({
      data: rows,
      columns: buildOrderColumns(false, true),
      getCoreRowModel: getCoreRowModel(),
      initialState: { columnVisibility: visibility },
    }),
  ).result.current;
}

describe("liste 'Bağlanan' sütunu", () => {
  it("'Metre'nin hemen yanında; seçicide adı 'İş emrine bağlanan'; sıralanmaz", () => {
    const cols = buildOrderColumns(false, true);
    const ids = cols.map((c) => c.id);
    expect(ids.indexOf(ALLOCATED_COLUMN_ID)).toBe(ids.indexOf("metre") + 1);
    const col = cols.find((c) => c.id === ALLOCATED_COLUMN_ID)!;
    expect((col.meta as { label?: string }).label).toBe("İş emrine bağlanan");
    expect(col.enableSorting).toBe(false);
  });

  it("VARSAYILAN AÇIK (2026-11-29): listede gizli sütun yok; eski saklı `false` geçişte düşer", () => {
    expect(ORDER_DEFAULT_VISIBILITY).toEqual({});
    expect(ORDER_LEGACY_HIDDEN_COLUMNS).toEqual([ALLOCATED_COLUMN_ID]);
    const t = tableOf([order({ allocatedMeters: 1, measuredMeters: 2 })]);
    const c = t.getColumn(ALLOCATED_COLUMN_ID)!;
    expect(c.getIsVisible()).toBe(true);
    expect(c.getCanHide()).toBe(true);
  });

  it("hücre metni Excel ile aynı, ipucu var, tamamı bağlıysa yeşil", () => {
    const o = order({ allocatedMeters: 500, measuredMeters: 500 });
    const { container } = render(<AllocationCell order={o} />);
    const span = container.querySelector("span")!;
    expect(span.textContent).toBe(orderAllocationText(o));
    expect(span.getAttribute("title")).toBe(ORDER_ALLOCATION_TITLE);
    expect(span.className).toContain("text-success");
  });

  it("başlık düz metin; açıklaması baloncuk için `meta.description`ta (örnek sayılı tam cümle)", () => {
    const t = tableOf([order()]);
    const header = t.getFlatHeaders().find((h) => h.column.id === ALLOCATED_COLUMN_ID)!;
    const { container } = render(<>{flexRender(header.column.columnDef.header, header.getContext())}</>);
    expect(container.textContent).toBe("İş emrine bağlanan");
    expect(header.column.columnDef.meta?.description).toMatch(/^İş emirlerinde .*Örnek: \d+ \/ \d+/);
  });

  it("anlamı kendiliğinden belli olmayan her sütunun açıklaması var", () => {
    const cols = buildOrderColumns(false, true);
    const need = ["deadline", "lines", "shipped", "metre", ALLOCATED_COLUMN_ID, "nerede", "workOrder"];
    for (const id of need) {
      const c = cols.find((x) => (x.id ?? (x as { accessorKey?: string }).accessorKey) === id)!;
      expect(c.meta?.description, id).toMatch(/Örnek:/);
    }
  });
});
