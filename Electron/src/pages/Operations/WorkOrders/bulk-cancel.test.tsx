import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import type { WorkOrder } from "./types";

const getCancelImpact = vi.fn();
const cancelWithDecisions = vi.fn();
vi.mock("./service", () => ({
  workOrderService: {
    getCancelImpact: (...a: unknown[]) => getCancelImpact(...a),
    cancelWithDecisions: (...a: unknown[]) => cancelWithDecisions(...a),
  },
}));

import { WorkOrderCancelMenuItem } from "./WorkOrderCancelMenuItem";
import { WorkOrderBulkCancelDialog } from "./WorkOrderBulkCancelDialog";
import { impactBlockReason } from "./bulk-cancel";
import type { WorkOrderCancelImpact } from "./service";

function wo(id: string, status: WorkOrder["status"] = "PLANNED" as WorkOrder["status"]): WorkOrder {
  return { id, workOrderNumber: `IE-${id}`, status } as unknown as WorkOrder;
}

function impact(id: string, extra: Partial<WorkOrderCancelImpact> = {}): { data: WorkOrderCancelImpact } {
  return {
    data: {
      workOrderId: id,
      batchNumber: `IE-${id}`,
      status: "PLANNED",
      canCancel: true,
      blockReason: null,
      travelerCardCount: 1,
      rollCount: 4,
      processedCount: 0,
      atSubcontractorCount: 0,
      fasonInFlightCount: 0,
      rolls: [],
      rollsTruncated: false,
      openDispatches: [],
      batches: [],
      fasonBlock: { atSubcontractorCount: 0, returnedFromSubcontractorCount: 0, subcontractorReturnInProductionCount: 0 },
      canSwitchToClose: false,
      closeHint: null,
      ...extra,
    },
  };
}

function renderMenu(clicked: WorkOrder, selected: WorkOrder[], onCancel = vi.fn()) {
  renderWithProviders(
    <ContextMenu>
      <ContextMenuTrigger>
        <div>satır {clicked.id}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <WorkOrderCancelMenuItem workOrder={clicked} getSelected={() => selected} onCancel={onCancel} />
      </ContextMenuContent>
    </ContextMenu>,
  );
  fireEvent.contextMenu(screen.getByText(`satır ${clicked.id}`));
  return onCancel;
}

describe("WorkOrderCancelMenuItem", () => {
  it("seçili 3 satırdan birine sağ tık → 'Seçili 3 iş emrini iptal et' ve 3 hedef", async () => {
    const sel = [wo("a"), wo("b"), wo("c")];
    const onCancel = renderMenu(sel[2]!, sel);
    await userEvent.click(await screen.findByText("Seçili 3 iş emrini iptal et"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect((onCancel.mock.calls[0]![0] as WorkOrder[]).map((w) => w.id)).toEqual(["a", "b", "c"]);
  });

  it("seçim dışı satıra sağ tık → yalnız o satır", async () => {
    const onCancel = renderMenu(wo("z"), [wo("a"), wo("b")]);
    const item = await screen.findByText("İptal et");
    expect(screen.queryByText(/Seçili/)).toBeNull();
    await userEvent.click(item);
    expect((onCancel.mock.calls[0]![0] as WorkOrder[]).map((w) => w.id)).toEqual(["z"]);
  });

  it("seçim dışı tamamlanmış satırda öğe çizilmez (bugünkü davranış)", async () => {
    renderMenu(wo("z", "COMPLETED" as WorkOrder["status"]), [wo("a"), wo("b")]);
    await screen.findByText("satır z");
    expect(screen.queryByText(/İptal et/)).toBeNull();
  });
});

describe("impactBlockReason", () => {
  it("backend engeli cümlesiyle; fason kararı gerekiyorsa engel; temizse null", () => {
    expect(impactBlockReason(impact("x", { canCancel: false, blockReason: "Sevk edilmiş top var" }).data)).toBe(
      "Sevk edilmiş top var",
    );
    expect(impactBlockReason(impact("x", { fasonInFlightCount: 2 }).data)).toMatch(/2 top fasonda/);
    expect(
      impactBlockReason(impact("x", { fasonRemainder: { count: 1, totalQty: 50, items: [] } }).data),
    ).toMatch(/kısmi kabullü/);
    expect(impactBlockReason(impact("x").data)).toBeNull();
  });
});

describe("WorkOrderBulkCancelDialog", () => {
  beforeEach(() => {
    getCancelImpact.mockReset();
    cancelWithDecisions.mockReset();
  });

  it("her iş emrini listeler, engelliyi nedeniyle ayırır; SIRAYLA iptal eder, hata diğerlerini durdurmaz", async () => {
    getCancelImpact.mockImplementation((id: string) => {
      if (id === "f") return Promise.resolve(impact(id, { fasonInFlightCount: 3 }));
      if (id === "x") return Promise.resolve(impact(id, { canCancel: false, blockReason: "Çuvalda top var" }));
      return Promise.resolve(impact(id));
    });
    let inFlight = 0;
    let maxInFlight = 0;
    cancelWithDecisions.mockImplementation(async (id: string) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      if (id === "b") {
        throw { response: { data: { message: "İş emri bu arada tamamlandı", details: { code: "WO_CONFLICT" } } } };
      }
      return { success: true };
    });
    const onDone = vi.fn();
    const targets = [wo("a"), wo("b"), wo("c"), wo("d", "COMPLETED" as WorkOrder["status"]), wo("f"), wo("x")];
    renderWithProviders(<WorkOrderBulkCancelDialog open onOpenChange={() => {}} workOrders={targets} onDone={onDone} />);

    const planned = await screen.findByTestId("wo-bulk-cancel-planned");
    expect(planned).toHaveTextContent("İptal edilecek (3)");
    expect(planned).toHaveTextContent("IE-a");
    expect(planned).toHaveTextContent("4 top · 1 refakat kartı");
    const blocked = screen.getByTestId("wo-bulk-cancel-blocked");
    expect(blocked).toHaveTextContent("İptal edilemeyecek (3)");
    expect(blocked).toHaveTextContent("Tamamlanmış");
    expect(blocked).toHaveTextContent("3 top fasonda");
    expect(blocked).toHaveTextContent("Çuvalda top var");
    // Tamamlanmış iş emrinin önizlemesi bile istenmez.
    expect(getCancelImpact).not.toHaveBeenCalledWith("d", expect.anything());

    const submit = screen.getByRole("button", { name: "3 iş emrini iptal et" });
    expect(submit).toBeDisabled(); // gerekçe zorunlu
    await userEvent.click(screen.getByRole("button", { name: "Müşteri vazgeçti" }));
    await userEvent.click(submit);

    const result = await screen.findByTestId("wo-bulk-cancel-result");
    expect(maxInFlight).toBe(1);
    expect(cancelWithDecisions.mock.calls.map((c) => c[0])).toEqual(["a", "b", "c"]);
    expect(cancelWithDecisions.mock.calls[0]![1]).toEqual({ reason: "Müşteri vazgeçti" });
    expect(cancelWithDecisions.mock.calls[0]![2]).toEqual({ quiet: true });
    expect(result).toHaveTextContent("2 iptal edildi, 4 iptal edilemedi.");
    expect(result).toHaveTextContent("İş emri bu arada tamamlandı");
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
