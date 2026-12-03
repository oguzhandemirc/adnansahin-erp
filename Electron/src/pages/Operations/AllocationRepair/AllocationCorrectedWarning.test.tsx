// =============================================================================
// Bekçi: ELLE SİPARİŞ DÜZELTMESİ UYARISI (2026-12-03) — storno + "Onar" önizlemesi.
//   §1 Storno diyaloğu: `allocationCorrected` doluysa sarı uyarı görünür, onay düğmesi KAPANMAZ
//      (gerekçe yazılınca etkin), bağlantı Sevk Tahsis Onarımı'nı ikinci sekmeyle açar.
//   §2 Alan null / bayrak açık (workOrderPriorityOn) → uyarı YOK.
//   §3 Onarım diyaloğu: uyarı görünür (bağlantısız — zaten o sayfa), "yaz" düğmesi etkin.
//
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03, geri alındı): UndoDispatchDialog'tan
//   `<AllocationCorrectedWarning …/>` satırı silinince §1 KIRMIZI; uyarının
//   `mark.workOrderPriorityOn` koşulu silinince §2 KIRMIZI.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { UndoDispatchDialog } from "@/pages/Operations/Shipments/UndoDispatchDialog";
import { RepairPreviewDialog } from "./RepairPreviewDialog";
import type { AllocationCorrectedMark } from "./AllocationCorrectedWarning";

const get = vi.fn();
const openTab = vi.fn();
vi.mock("@/services/apiClient", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn() },
}));
vi.mock("@/store/tabs", () => ({
  useTabsStore: (sel: (s: { openTab: unknown }) => unknown) => sel({ openTab }),
}));

const MARK: AllocationCorrectedMark = { count: 1, lastAt: "2026-12-03T09:00:00.000Z", workOrderPriorityOn: false };

const undoPreview = (allocationCorrected: AllocationCorrectedMark | null) => ({
  shipmentId: "sh1", shipmentNo: "SVK0312260001", status: "DISPATCHED", dispatchedAt: "2026-12-03T08:00:00.000Z",
  customerName: "Müşteri A", branchName: null, plateNumber: null, driverName: null,
  canUndo: true, blockReason: null, sackCount: 1, rollCount: 1, swatchCount: 0,
  sacks: [{ id: "s1", sackNo: "C1", rollCount: 1, rolls: [] }], looseRolls: [],
  affectedOrders: ["SIP1"], voidsDispatchNote: true, confirmationEnabled: false, returnTargets: [],
  allocationCorrected,
});

const repairPreview = (allocationCorrected: AllocationCorrectedMark | null) => ({
  shipmentId: "sh1", shipmentNo: "SVK0312260001", customer: { id: "c1", name: "Müşteri A" },
  icerikMetraj: 300, yazilanMetraj: 0, yazilacakMetraj: 300, enToleransCm: 0, fazlaSevkYazilir: false,
  kalemler: [{ orderLineId: "l1", orderNumber: "SIP1", itemName: "Kumaş", colorName: null, width: null, acikOnce: 300, yazilacak: 300, acikSonra: 0 }],
  allocationCorrected,
});

beforeEach(() => {
  get.mockReset();
  openTab.mockReset();
});

describe("storno diyaloğu — elle düzeltme uyarısı", () => {
  it("§1 uyarı görünür, onay düğmesi kapanmaz, bağlantı ikinci sekmeyi açar", async () => {
    get.mockResolvedValue({ data: { success: true, data: undoPreview(MARK) } });
    renderWithProviders(<UndoDispatchDialog shipmentId="sh1" onOpenChange={() => {}} />);
    const uyari = await screen.findByTestId("allocation-corrected-warning");
    expect(uyari.textContent).toContain("elle sipariş düzeltmesi yapılmıştı");
    expect(uyari.textContent).toContain("Yanlış siparişe sayılan");
    await userEvent.type(screen.getByPlaceholderText(/araç yüklenmeden/), "yanlış araç");
    expect(screen.getByRole("button", { name: /Geri Al ve Kapat/ })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: /Sevk Tahsis Onarımı’nı aç/ }));
    expect(openTab).toHaveBeenCalledWith("/operations/allocation-repair", { state: { tab: "misallocated" } });
  });

  it("§2 alan null ya da iş emri önceliği açık → uyarı yok", async () => {
    get.mockResolvedValue({ data: { success: true, data: undoPreview(null) } });
    const { unmount } = renderWithProviders(<UndoDispatchDialog shipmentId="sh1" onOpenChange={() => {}} />);
    await screen.findByText("Karşılanması geri alınacak siparişler");
    expect(screen.queryByTestId("allocation-corrected-warning")).toBeNull();
    unmount();

    get.mockResolvedValue({ data: { success: true, data: undoPreview({ ...MARK, workOrderPriorityOn: true }) } });
    renderWithProviders(<UndoDispatchDialog shipmentId="sh1" onOpenChange={() => {}} />);
    await screen.findByText("Karşılanması geri alınacak siparişler");
    expect(screen.queryByTestId("allocation-corrected-warning")).toBeNull();
  });
});

describe("onarım diyaloğu — elle düzeltme uyarısı", () => {
  it("§3 uyarı görünür (bağlantısız), yaz düğmesi etkin", async () => {
    get.mockResolvedValue({ data: { success: true, data: repairPreview(MARK) } });
    const satir = {
      shipmentId: "sh1", shipmentNo: "SVK0312260001", dispatchedAt: null, customer: null, orderNumbers: ["SIP1"],
      icerikMetraj: 300, yazilanMetraj: 0, bosluk: 300, onarilabilirMetraj: 300,
    };
    renderWithProviders(<RepairPreviewDialog satir={satir} calisiyor={false} onOpenChange={() => {}} onOnar={() => {}} />);
    await screen.findByTestId("allocation-corrected-warning");
    expect(screen.queryByRole("button", { name: /Sevk Tahsis Onarımı’nı aç/ })).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: /300 m yaz/ })).toBeEnabled());
  });
});
