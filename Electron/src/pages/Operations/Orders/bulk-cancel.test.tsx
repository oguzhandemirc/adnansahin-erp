import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import type { Order } from "./types";

const getCancelPreview = vi.fn();
const cancelWithActions = vi.fn();
vi.mock("./service", () => ({
  orderService: {
    getCancelPreview: (...a: unknown[]) => getCancelPreview(...a),
    cancelWithActions: (...a: unknown[]) => cancelWithActions(...a),
  },
}));
vi.mock("@/pages/ReasonPresets/service", () => ({
  reasonPresetService: { list: () => Promise.resolve([]) },
}));

import { OrderCancelMenuItem } from "./OrderCancelMenuItem";
import { OrderBulkCancelDialog } from "./OrderBulkCancelDialog";
import { resolveMenuTargets, runSequential, bulkCancelSummary } from "./bulk-cancel";

function order(id: string, status: Order["status"] = "OPEN" as Order["status"]): Order {
  return {
    id,
    orderNumber: `SIP-${id}`,
    status,
    customer: { id: `c${id}`, code: `C${id}`, name: `Müşteri ${id}` },
  } as unknown as Order;
}

function preview(o: Order, extra: Record<string, unknown> = {}) {
  return {
    data: {
      orderId: o.id,
      orderNumber: o.orderNumber,
      affectedWorkOrders: [],
      activeShipments: [],
      canCancel: true,
      ...extra,
    },
  };
}

function renderMenu(clicked: Order, selected: Order[], onCancel = vi.fn()) {
  renderWithProviders(
    <ContextMenu>
      <ContextMenuTrigger>
        <div>satır {clicked.id}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <OrderCancelMenuItem order={clicked} getSelected={() => selected} onCancel={onCancel} />
      </ContextMenuContent>
    </ContextMenu>,
  );
  fireEvent.contextMenu(screen.getByText(`satır ${clicked.id}`));
  return onCancel;
}

describe("resolveMenuTargets", () => {
  const a = order("a");
  const b = order("b");
  const c = order("c");
  it("seçimin içindeki satır → tüm seçim", () => {
    expect(resolveMenuTargets(b, [a, b, c]).map((o) => o.id)).toEqual(["a", "b", "c"]);
  });
  it("seçimin dışındaki satır → yalnız o", () => {
    expect(resolveMenuTargets(order("z"), [a, b, c]).map((o) => o.id)).toEqual(["z"]);
  });
  it("seçim yoksa → yalnız o", () => {
    expect(resolveMenuTargets(a, []).map((o) => o.id)).toEqual(["a"]);
  });
});

describe("runSequential", () => {
  it("sırayla çağırır (paralel değil), hata diğerlerini durdurmaz", async () => {
    const log: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const res = await runSequential(["1", "2", "3"], async (x) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      log.push(`start ${x}`);
      await Promise.resolve();
      inFlight--;
      log.push(`end ${x}`);
      if (x === "2") {
        throw { response: { data: { message: "Sipariş tamamlanmış", details: { code: "ORDER_DONE" } } } };
      }
    });
    expect(maxInFlight).toBe(1);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
    expect(res.map((r) => r.ok)).toEqual([true, false, true]);
    expect(res[1]).toMatchObject({ error: "Sipariş tamamlanmış", code: "ORDER_DONE" });
  });

  it("özet metni", () => {
    expect(bulkCancelSummary(8, 2)).toBe("8 iptal edildi, 2 iptal edilemedi.");
    expect(bulkCancelSummary(3, 0)).toBe("3 sipariş iptal edildi.");
  });
});

describe("OrderCancelMenuItem", () => {
  it("seçili 3 satırdan birine sağ tık → 'Seçili 3 siparişi iptal et' ve 3 hedef", async () => {
    const sel = [order("a"), order("b"), order("c")];
    const onCancel = renderMenu(sel[1]!, sel);
    const item = await screen.findByText("Seçili 3 siparişi iptal et");
    await userEvent.click(item);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect((onCancel.mock.calls[0]![0] as Order[]).map((o) => o.id)).toEqual(["a", "b", "c"]);
  });

  it("seçim dışı satıra sağ tık → yalnız o satır", async () => {
    const sel = [order("a"), order("b"), order("c")];
    const onCancel = renderMenu(order("z"), sel);
    const item = await screen.findByText("İptal et");
    expect(screen.queryByText(/Seçili/)).toBeNull();
    await userEvent.click(item);
    expect((onCancel.mock.calls[0]![0] as Order[]).map((o) => o.id)).toEqual(["z"]);
  });
});

describe("OrderBulkCancelDialog", () => {
  beforeEach(() => {
    getCancelPreview.mockReset();
    cancelWithActions.mockReset();
  });

  it("her siparişi listeler, engelliyi nedeniyle ayırır; onayda SIRAYLA iptal eder, hata diğerlerini durdurmaz", async () => {
    const a = order("a");
    const b = order("b");
    const c = order("c");
    const done = order("d", "COMPLETED" as Order["status"]);
    const shipped = order("e");
    getCancelPreview.mockImplementation((id: string) => {
      if (id === "e") {
        return Promise.resolve(
          preview(shipped, { canCancel: false, activeShipments: [{ shipmentNo: "SVK-9", status: "PLANNED" }] }),
        );
      }
      if (id === "a") {
        return Promise.resolve(
          preview(a, {
            affectedWorkOrders: [
              { id: "wo1", workOrderNumber: "IE-1", defaultAction: "CONVERT_TO_STOCK", allowedActions: [] },
            ],
          }),
        );
      }
      return Promise.resolve(preview(order(id)));
    });
    cancelWithActions.mockImplementation((id: string) =>
      id === "b"
        ? Promise.reject({ response: { data: { message: "Sipariş bu arada tamamlandı", details: { code: "CONFLICT" } } } })
        : Promise.resolve({ success: true }),
    );
    const onDone = vi.fn();
    renderWithProviders(
      <OrderBulkCancelDialog open onOpenChange={() => {}} orders={[a, b, c, done, shipped]} onDone={onDone} />,
    );

    const planned = await screen.findByTestId("bulk-cancel-planned");
    expect(planned).toHaveTextContent("İptal edilecek (3)");
    expect(planned).toHaveTextContent("SIP-a");
    expect(planned).toHaveTextContent("Müşteri a");
    expect(planned).toHaveTextContent("IE-1: stoğa çevrilir");
    const blocked = screen.getByTestId("bulk-cancel-blocked");
    expect(blocked).toHaveTextContent("İptal edilemeyecek (2)");
    expect(blocked).toHaveTextContent("SIP-d");
    expect(blocked).toHaveTextContent("Tamamlanmış");
    expect(blocked).toHaveTextContent("SVK-9");
    // Tamamlanmış siparişin önizlemesi bile istenmez.
    expect(getCancelPreview).not.toHaveBeenCalledWith("d", expect.anything());

    await userEvent.click(screen.getByRole("button", { name: "3 siparişi iptal et" }));

    const result = await screen.findByTestId("bulk-cancel-result");
    expect(cancelWithActions.mock.calls.map((c) => c[0])).toEqual(["a", "b", "c"]);
    expect(cancelWithActions.mock.calls[0]![1]).toEqual([{ workOrderId: "wo1", action: "CONVERT_TO_STOCK" }]);
    expect(cancelWithActions.mock.calls[0]![3]).toEqual({ quiet: true });
    expect(result).toHaveTextContent("2 iptal edildi, 3 iptal edilemedi.");
    expect(result).toHaveTextContent("Sipariş bu arada tamamlandı");
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("sonuç ekranında plan DONAR: pencere odağı planı yeniden çekmez", async () => {
    const a = order("a");
    getCancelPreview.mockImplementation(() => Promise.resolve(preview(a)));
    cancelWithActions.mockResolvedValue({ success: true });
    renderWithProviders(<OrderBulkCancelDialog open onOpenChange={() => {}} orders={[a]} />);
    await screen.findByTestId("bulk-cancel-planned");
    await userEvent.click(screen.getByRole("button", { name: "1 siparişi iptal et" }));
    const result = await screen.findByTestId("bulk-cancel-result");
    expect(result).toHaveTextContent("1 sipariş iptal edildi.");
    const calls = getCancelPreview.mock.calls.length;
    // Sunucu artık "iptal edilemez" diyor; odakla yeniden çekilseydi edilemedi kovasına düşerdi.
    getCancelPreview.mockImplementation(() =>
      Promise.resolve(preview(a, { canCancel: false, activeShipments: [{ shipmentNo: "SVK-1", status: "PLANNED" }] })),
    );
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((r) => setTimeout(r, 30));
    focusManager.setFocused(undefined);
    expect(getCancelPreview.mock.calls.length).toBe(calls);
    expect(screen.getByTestId("bulk-cancel-result")).toHaveTextContent("1 sipariş iptal edildi.");
  });
});
