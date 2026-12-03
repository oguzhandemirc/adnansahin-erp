// =============================================================================
// Bekçi: TOPLU DÜZELTME PARÇALAMA (2026-12-03 ölçümü — sunucu uygulama başına en çok
// SHIPMENTS_PER_APPLY sevkiyat, aşan 400 TOO_MANY_SHIPMENTS).
//   §1 chunkMovesByShipment: bir sevkiyatın hamleleri bölünmez, parça başına ≤ max sevkiyat, sıra korunur.
//   §2 Diyalog: 12 sevkiyatlık seçim 2 ardışık /apply (10 + 2 sevkiyat), parça başına AYRI token,
//      tek özet toast; önizleme TEK istek.
//   §3 İkinci parça düşerse ilk parça yazılmış sayılır: uyarı toast'ı + liste tazelenir (onApplied).
//
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03, geri alındı): diyalog mutationFn'de `chunks[i]` yerine
//   `moves` gönderilince §2 KIRMIZI; chunkMovesByShipment'te `n === max` kesimi silinince §1 KIRMIZI.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { renderWithProviders } from "@/test/render";
import { MisallocationPreviewDialog } from "./MisallocationPreviewDialog";
import { chunkMovesByShipment, SHIPMENTS_PER_APPLY } from "./misallocated-utils";
import type { CorrectionResult, MisallocationMove } from "./misallocatedService";

const post = vi.fn();
vi.mock("@/services/apiClient", () => ({
  default: { get: vi.fn(), post: (...a: unknown[]) => post(...a) },
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

// 12 sevkiyat; sh1'de iki hamle (a1, a1b) — aynı parçada kalmalı.
const MOVES: MisallocationMove[] = [
  { allocationId: "a1", toOrderLineId: "l" },
  ...Array.from({ length: 11 }, (_, i) => ({ allocationId: `a${i + 2}`, toOrderLineId: "l" })),
  { allocationId: "a1b", toOrderLineId: "l" },
];
const SHIP_OF = new Map<string, string>(MOVES.map((m) => [m.allocationId, m.allocationId === "a1b" ? "sh1" : `sh${m.allocationId.slice(1)}`]));

const resultFor = (moves: MisallocationMove[]): CorrectionResult => ({
  moves: moves.map((m) => ({
    allocationId: m.allocationId, shipmentId: SHIP_OF.get(m.allocationId)!, shipmentNo: `SVK-${SHIP_OF.get(m.allocationId)}`,
    sackNo: null, qty: 10,
    from: { orderLineId: "x", orderId: "ox", orderNumber: "SIP-ESKI" },
    to: { orderLineId: "l", orderId: "o", orderNumber: "SIP-DOGRU", quantity: 1000, shippedQtyAfter: 100 },
    exceedsLine: false,
  })),
  orders: [],
  shipments: [],
});

beforeEach(() => {
  post.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.warning).mockReset();
});

describe("chunkMovesByShipment", () => {
  it("§1 sevkiyat bölünmez, parça başına ≤ max sevkiyat, sıra korunur", () => {
    const parts = chunkMovesByShipment(MOVES, SHIP_OF, 10);
    expect(parts).toHaveLength(2);
    expect(parts[0]!.map((m) => m.allocationId)).toEqual(["a1", "a1b", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10"]);
    expect(parts[1]!.map((m) => m.allocationId)).toEqual(["a11", "a12"]);
    for (const p of parts) expect(new Set(p.map((m) => SHIP_OF.get(m.allocationId))).size).toBeLessThanOrEqual(10);
    expect(chunkMovesByShipment(MOVES.slice(0, 3), SHIP_OF, 10)).toHaveLength(1);
    expect(SHIPMENTS_PER_APPLY).toBe(10);
  });
});

describe("toplu düzeltme diyaloğu — parçalı uygulama", () => {
  const ac = async (onApplied = vi.fn()) => {
    renderWithProviders(
      <MisallocationPreviewDialog moves={MOVES} onOpenChange={() => {}} onApplied={onApplied} onStale={() => {}} />,
    );
    await screen.findByTestId("apply-parts");
    await userEvent.type(screen.getByLabelText("Gerekçe"), "toplu sevk düzeltmesi");
    await userEvent.click(screen.getByRole("button", { name: "Onayla" }));
    return onApplied;
  };

  it("§2 iki ardışık /apply, ayrı token, tek özet; önizleme tek istek", async () => {
    post.mockImplementation((url: string, body: { moves: MisallocationMove[] }) =>
      Promise.resolve({ data: { success: true, data: resultFor(body.moves) } }),
    );
    const onApplied = await ac();
    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    const previews = post.mock.calls.filter((c) => String(c[0]).endsWith("/preview"));
    const applies = post.mock.calls.filter((c) => String(c[0]).endsWith("/apply")).map((c) => c[1] as { moves: MisallocationMove[]; clientToken: string; reason: string });
    expect(previews).toHaveLength(1);
    expect(applies).toHaveLength(2);
    expect(applies[0]!.moves).toHaveLength(11);
    expect(applies[1]!.moves.map((m) => m.allocationId)).toEqual(["a11", "a12"]);
    expect(applies[0]!.clientToken).not.toBe(applies[1]!.clientToken);
    expect(applies.every((a) => a.reason === "toplu sevk düzeltmesi")).toBe(true);
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith(expect.stringContaining("13 tahsis 2 parçada"));
  });

  it("§3 ikinci parça düşerse: uyarı + liste tazelenir", async () => {
    let n = 0;
    post.mockImplementation((url: string, body: { moves: MisallocationMove[] }) => {
      if (String(url).endsWith("/apply") && ++n === 2) return Promise.reject({ response: { status: 409, data: { details: { code: "ALLOCATION_STALE" } } } });
      return Promise.resolve({ data: { success: true, data: resultFor(body.moves) } });
    });
    const onApplied = await ac();
    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(vi.mocked(toast.warning)).toHaveBeenCalledWith(expect.stringContaining("2 parçanın 1 tanesi uygulandı"));
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
  });
});
