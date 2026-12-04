// =============================================================================
// DEPO HAREKET DÖKÜMÜ — TOP HÜCRESİ EN ÇOK İKİ SATIR (görsel kontrol 2026-12-04)
// =============================================================================
// Ölçülen kusur: 1366'da "barkod · kumaş · renk" tek mono satırdı ve dar sütunda
// 3–4 satıra kırılıyordu (ui-gorsel/4-depo-hareketleri.png). Kural:
//   ① barkod kendi satırında, KIRILMAZ (çuval no aynı satırda)
//   ② kumaş · renk ikinci satırda TEK satıra kırpılır (truncate), sabit genişlik
//   ③ tam metin hücrenin `title`ında — kırpma bilgi kaybı değildir
// =============================================================================
import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { WarehouseMovementRow } from "./movements";
import { WarehouseMovementsSheet } from "./WarehouseMovementsSheet";

const satir: WarehouseMovementRow = {
  id: "mv-1",
  eventType: "SHIPMENT" as WarehouseMovementRow["eventType"],
  direction: "OUT",
  isReversal: false,
  qty: "37.000",
  notes: null,
  createdAt: "2026-12-02T14:42:00.000Z",
  fromWarehouseId: "wh-1",
  toWarehouseId: null,
  fromWarehouse: { id: "wh-1", code: "DP-MERKEZ", name: "Merkez" } as WarehouseMovementRow["fromWarehouse"],
  toWarehouse: null,
  roll: {
    id: "r-1",
    barcode: "T021226F0235",
    width: null,
    item: { id: "i", name: "300TXTR NEGATİF ÇOK UZUN KUMAŞ ADI" },
    color: { id: "c", name: "038-GRİ" },
  } as WarehouseMovementRow["roll"],
  sack: { id: "s-1", sackNo: "417" },
  transfer: null,
  goodsReceipt: null,
  shipment: null,
  rollReturn: null,
  stockCount: null,
  user: null,
};

vi.mock("./service", () => ({
  listWarehouseMovements: vi.fn(async () => ({ data: [satir], nextCursor: null })),
}));

const warehouse = { id: "wh-1", code: "DP-MERKEZ", name: "Merkez" } as unknown as Parameters<
  typeof WarehouseMovementsSheet
>[0]["warehouse"];

describe("top hücresi", () => {
  it("⭐ barkod ayrı ve kırılmaz; kumaş · renk tek satıra kırpılır; tam metin title'da", async () => {
    renderWithProviders(<WarehouseMovementsSheet warehouse={warehouse} onClose={() => {}} />);
    const barkod = await screen.findByText("T021226F0235");
    // ① barkod tek başına bir öğe (eskiden "barkod · kumaş · renk" tek mono metindi)
    expect(barkod.textContent).toBe("T021226F0235");
    expect(barkod.parentElement!.className).toContain("whitespace-nowrap");
    expect(barkod.parentElement!.textContent).toContain("Çuval 417");
    // ② ikinci satır tek satıra kırpılır, sabit genişlikli kapta
    const detay = screen.getByText("300TXTR NEGATİF ÇOK UZUN KUMAŞ ADI · 038-GRİ");
    expect(detay.className).toContain("truncate");
    expect(detay.parentElement!.className).toMatch(/\bw-\d+/);
    // ③ tam metin hücrenin title'ında
    const hucre = screen.getByTestId("movement-roll-cell");
    expect(hucre.getAttribute("title")).toBe("T021226F0235 · 300TXTR NEGATİF ÇOK UZUN KUMAŞ ADI · 038-GRİ · Çuval 417");
    // Hücrede en çok iki satır bloğu (barkod satırı + ayrıntı satırı)
    expect(hucre.firstElementChild!.children).toHaveLength(2);
  });
});
