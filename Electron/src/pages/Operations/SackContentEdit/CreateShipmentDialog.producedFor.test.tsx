import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";

// ═══════════════════════════════════════════════════════════════════════════
// BEKÇİ — Sevkiyat Kur: iş emri siparişi ön-seçimi ve uyarıları (2026-12-03)
//   §1 bayrak AÇIK → iş emri siparişi modal açılınca SEÇİLİ gelir
//   §2 bayrak KAPALI → seçili gelmez (bugünkü davranış), rozet yine görünür
//   §3 toplar başka müşterinin siparişi için üretildiyse ayrı, belirgin uyarı
//   §4 eski backend (alan yok) → seçim yok, rozet/uyarı yok
// ═══════════════════════════════════════════════════════════════════════════

const prefer = vi.fn(() => true);
vi.mock("@/hooks/usePricingEnabled", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/hooks/usePricingEnabled")>();
  return {
    ...mod,
    useCustomerBranchesEnabled: () => false,
    useShippingOrderRequirement: () => "warn",
    useShippingWeighRequiredEnabled: () => false,
    useShipmentManualSackCountEnabled: () => false,
    useShippingPreferWorkOrderOrder: () => prefer(),
  };
});
vi.mock("./ContentMismatchBanner", () => ({ ShipmentMismatchSummary: () => null }));

const previewShipment = vi.fn();
const listOpenOrders = vi.fn();
vi.mock("./service", () => ({
  sackHubService: {
    previewShipment: (...a: unknown[]) => previewShipment(...a),
    listOpenOrders: (...a: unknown[]) => listOpenOrders(...a),
    getDestinationLock: () => new Promise(() => {}),
    createShipment: vi.fn(),
  },
}));

import { CreateShipmentDialog } from "./CreateShipmentDialog";

const sack = { id: "s1", sackNo: "CV-1", weightKg: 12, customer: { id: "c1", name: "ACME" }, branch: null, hasNote: false, notePreview: null };
const openOrder = (id: string, no: string, orderDate: string) => ({
  order: { id, orderNumber: no, status: "OPEN", deadline: null, orderDate, customer: { id: "c1", name: "ACME" }, branch: null },
  lines: [{
    lineId: `${id}-l`, item: { id: "mitra", code: "M", name: "MİTRA" }, color: { id: "krem", code: "03", name: "KREM" },
    width: null, customerItemName: null, customerColorName: null, requested: 850, shipped: 0, openQty: 850, warehouseAvailable: 0, covered: false,
  }],
});
const pf = (orderId: string, no: string, customerId = "c1", customerName = "ACME") => ({
  orderId, orderNumber: no, status: "OPEN", customerId, customerName, branchId: null,
  meters: 1893, rollCount: 47, specs: [{ itemId: "mitra", colorId: "krem" }],
});
const preview = (producedForOrders?: unknown[]) => ({
  success: true,
  data: { sacks: [], lines: [], warnings: [], totals: { totalMeters: 0, sackCount: 1, surplusMeters: 0 }, ...(producedForOrders ? { producedForOrders } : {}) },
});

const render = () =>
  renderWithProviders(<CreateShipmentDialog sacks={[sack]} onOpenChange={vi.fn()} onCreated={vi.fn()} />);
const checkbox = (no: string) => screen.getByRole("checkbox", { name: `${no} seç` });

beforeEach(() => {
  prefer.mockReset();
  previewShipment.mockReset();
  listOpenOrders.mockReset();
  listOpenOrders.mockResolvedValue({
    success: true,
    data: [openOrder("old", "SIP0109260029", "2026-09-01T09:00:00.000Z"), openOrder("wo", "SIP2610260001", "2026-10-26T09:00:00.000Z")],
  });
});

describe("CreateShipmentDialog — iş emri siparişi", () => {
  it("§1 bayrak açık → iş emri siparişi ön-seçili, diğeri değil", async () => {
    prefer.mockReturnValue(true);
    previewShipment.mockResolvedValue(preview([pf("wo", "SIP2610260001")]));
    render();
    await screen.findByText("SIP0109260029");
    await waitFor(() => expect(checkbox("SIP2610260001").getAttribute("data-state")).toBe("checked"));
    expect(checkbox("SIP0109260029").getAttribute("data-state")).toBe("unchecked");
  });

  it("§2 bayrak kapalı → ön-seçim yok, rozet var", async () => {
    prefer.mockReturnValue(false);
    previewShipment.mockResolvedValue(preview([pf("wo", "SIP2610260001")]));
    render();
    await screen.findByText("SIP0109260029");
    await screen.findByText(/Bu çuvallar için üretildi/);
    expect(checkbox("SIP2610260001").getAttribute("data-state")).toBe("unchecked");
  });

  it("§3 başka müşteri için üretildiyse belirgin uyarı", async () => {
    prefer.mockReturnValue(true);
    previewShipment.mockResolvedValue(preview([pf("x", "SIP-BASKA", "c2", "BAŞKA FİRMA")]));
    render();
    expect(await screen.findByText("Toplar başka müşterinin siparişi için üretildi")).toBeTruthy();
    expect(screen.getByText(/BAŞKA FİRMA/)).toBeTruthy();
    await screen.findByText("SIP0109260029");
    expect(checkbox("SIP0109260029").getAttribute("data-state")).toBe("unchecked");
  });

  it("§5 şubesiz İE siparişi + şubeli sevkiyat → ön-seçim YOK, görünmez seçim/çip yok", async () => {
    prefer.mockReturnValue(true);
    // Açık sipariş ucu şubeyi TAM eşleşmeyle süzer: şubesiz "wo" listede dönmez.
    listOpenOrders.mockImplementation((p: { branchId?: string }) =>
      Promise.resolve({ success: true, data: p.branchId ? [openOrder("old", "SIP0109260029", "2026-09-01T09:00:00.000Z")] : [] }),
    );
    previewShipment.mockResolvedValue(preview([pf("wo", "SIP2610260001")]));
    renderWithProviders(
      <CreateShipmentDialog
        sacks={[{ ...sack, branch: { id: "b1", name: "Şube 1", code: null } }]}
        onOpenChange={vi.fn()}
        onCreated={vi.fn()}
      />,
    );
    await screen.findByText("SIP0109260029");
    // Ön-seçim uygulanmış olsaydı "wo" görünmez seçim olarak çipte çıkardı (negatif sonda).
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelectorAll("[data-hidden-selected]")).toHaveLength(0);
    expect(screen.queryByText(/Listede görünmeyen seçim/)).toBeNull();
    expect(checkbox("SIP0109260029").getAttribute("data-state")).toBe("unchecked");
  });

  it("§4 eski backend (alan yok) → bugünkü davranış", async () => {
    prefer.mockReturnValue(true);
    previewShipment.mockResolvedValue(preview());
    render();
    await screen.findByText("SIP0109260029");
    expect(screen.queryByText(/üretildi/)).toBeNull();
    expect(checkbox("SIP2610260001").getAttribute("data-state")).toBe("unchecked");
  });
});
