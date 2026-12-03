// =============================================================================
// BEKÇİ — DataTable: inline satır handler'ı satır memo'sunu KIRMAZ (2026-12-03)
// =============================================================================
// ⭐ SINIF: "ebeveyn render'ı = tüm satırlar". Sayfalar `rowContextMenu` / `onRowClick`i inline
//    verir (Orders, WorkOrders, Shipments, Rolls, SacksListView, WeavingOrders, Returns,
//    WarpBeams). Her ebeveyn render'ında yeni referans DataTableRow memo'sunu kırıyor, 1000+
//    satır × hücre + satır başına Radix ContextMenu yeniden çiziliyordu. Saha 2026-12-03:
//    Siparişler `useIsTabActive()` okuduğu için HER sekme giriş/çıkışında kasıyordu.
// ⭐ BAYAT MENÜ YOK: fonksiyonlar ref'te; menü İÇERİĞİ açılışta güncel closure ile hesaplanır
//    (vaka 2). `null` dönen satırda ContextMenu sarmalayıcısı yok (vaka 3).
// ⭐ NEGATİF SONDA (2026-12-03, ölçüldü):
//    · DataTable'da satıra `stableRowClick`/`stableRowMenu` yerine ham `onRowClick`/
//      `rowContextMenu` verilince vaka 1 kırmızı (hücre render sayısı 0 yerine N).
//    · `RowMenuContent` yerine satır render'ında önceden hesaplanan menü konunca vaka 2
//      kırmızı (açılan menü eski metni gösterir).
// =============================================================================
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { renderWithProviders } from "@/test/render";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { DataTable } from "./DataTable";

interface Row {
  id: string;
  name: string;
}

const N = 20;
const ROWS: Row[] = Array.from({ length: N }, (_, i) => ({ id: `r${i}`, name: `Satır ${i}` }));
let cellRenders = 0;
const COLUMNS: ColumnDef<Row>[] = [
  {
    accessorKey: "name",
    header: "Ad",
    cell: ({ row }) => {
      cellRenders++;
      return row.original.name;
    },
  },
];

let bump: () => void = () => {};
const clicked = vi.fn();

function Harness() {
  const [version, setVersion] = useState(1);
  bump = () => setVersion((v) => v + 1);
  const table = useReactTable({
    data: ROWS,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => r.id,
    enableRowSelection: false,
  });
  return (
    <DataTable<Row>
      table={table}
      // Bilerek INLINE — sahadaki 8 sayfanın kalıbı.
      onRowClick={(r) => clicked(r.id, version)}
      rowContextMenu={(r) =>
        r.id === "r1" ? null : <ContextMenuItem>{`Menü v${version} ${r.name}`}</ContextMenuItem>
      }
    />
  );
}

function rowOf(name: string): HTMLElement {
  return screen.getByText(name).closest("tr") as HTMLElement;
}

beforeEach(() => {
  cellRenders = 0;
  clicked.mockReset();
});

describe("DataTable — satır memo'su inline handler'a dayanır", () => {
  it("⭐ ebeveyn yeni inline handler'larla render olunca HİÇBİR hücre yeniden çizilmez", () => {
    renderWithProviders(<Harness />);
    expect(cellRenders).toBeGreaterThanOrEqual(N);
    cellRenders = 0;
    act(() => bump());
    act(() => bump());
    expect(cellRenders).toBe(0);
  });

  it("⭐ sağ tık menüsü ve satır tıkı EN GÜNCEL closure'ı kullanır", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderWithProviders(<Harness />);
      // Kapalıyken içerik mount değil (Radix) — açılış anında hesaplanacak.
      expect(screen.queryByText(/Menü v1/)).toBeNull();
      act(() => bump()); // version 2 — satırlar memo ile atlanır
      fireEvent.contextMenu(rowOf("Satır 3"));
      expect(await screen.findByText("Menü v2 Satır 3")).toBeTruthy();
      expect(screen.queryByText(/Menü v1/)).toBeNull();
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      act(() => bump()); // version 3
      fireEvent.click(rowOf("Satır 5"), { detail: 1 });
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(clicked).toHaveBeenCalledWith("r5", 3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("⭐ `null` dönen satırda ContextMenu YOK, diğerlerinde var", async () => {
    renderWithProviders(<Harness />);
    fireEvent.contextMenu(rowOf("Satır 1"));
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.contextMenu(rowOf("Satır 2"));
    expect(await screen.findByRole("menu")).toBeTruthy();
    expect(screen.getByText("Menü v1 Satır 2")).toBeTruthy();
  });
});
