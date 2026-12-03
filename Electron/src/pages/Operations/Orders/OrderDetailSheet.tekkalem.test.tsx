// Tek açık kalemli siparişte "İş emri oluştur" seçim beklemeden basılabilir (2026-12-04 kullanıcı:
// "zaten bir kalem varsa direkt basılabilmeli, niye seçmem gerekiyor"). Kalem kendiliğinden seçili gelir.
// Negatif sonda (kırmızı görüldü): ön-seçim kaldırılınca (useEffect yine boş küme) ilk iki vaka ❌.
import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { OrderDetailSheet } from "./OrderDetailSheet";
import type { Order, OrderLine } from "./types";

vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: () => true }) }));
vi.mock("./service", () => ({ orderService: { getById: vi.fn(() => new Promise(() => {})), manualClose: vi.fn() } }));
vi.mock("@/pages/Operations/Returns/service", () => ({ returnsService: { summaryForOrder: vi.fn(() => new Promise(() => {})) } }));
vi.mock("@/pages/Operations/WorkOrders/CoveragePanel", () => ({ CoveragePanel: () => null }));
vi.mock("./OrderShipmentsCard", () => ({ OrderShipmentsCard: () => null }));
vi.mock("./OrderNeredeCard", () => ({ OrderNeredeCard: () => null }));
vi.mock("@/components/RecordInfoButton", () => ({ RecordInfoButton: () => null }));
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useOpenTarget: () => vi.fn() }));

const line = (id: string, over: Partial<Record<string, unknown>> = {}) =>
  ({
    id,
    itemId: "x",
    colorId: "c",
    quantity: 1000,
    shippedQty: 0,
    unit: "MT",
    width: 330,
    unitPrice: null,
    customerItemName: null,
    customerColorName: null,
    resolvedCustomerColorName: null,
    cutNote: null,
    cancelledAt: null,
    item: { id: "x", code: "X", name: "2024" },
    color: { id: "c", code: "R", name: "55-BEYAZ", hex: null },
    workOrderLinks: [],
    ...over,
  }) as unknown as OrderLine;

const order = (lines: OrderLine[], status = "APPROVED") =>
  ({
    id: "o1",
    orderNumber: "SIP0412260001",
    status,
    shippedQty: 0,
    customerId: "c1",
    customer: { id: "c1", code: "MUS1", name: "MÜŞTERİ" },
    branch: null,
    currency: "TRY",
    orderDate: "2026-12-04T09:00:00Z",
    deadline: null,
    completedAt: null,
    manualCloseReason: null,
    sevk: { kind: "NONE", text: "Gönderilmedi", shipped: 0, requested: 1000, unit: "MT" },
    lines,
    createdAt: "2026-12-04T09:00:00Z",
    updatedAt: "2026-12-04T09:00:00Z",
  }) as unknown as Order;

const render = (o: Order, onCreate = vi.fn()) => {
  renderWithProviders(
    <OrderDetailSheet order={o} open onOpenChange={() => {}} onCreateWorkOrder={onCreate} onEdit={() => {}} />,
  );
  return onCreate;
};

const woButton = () => screen.findByRole("button", { name: /^İş emri oluştur/ });

describe("OrderDetailSheet — tek açık kalem kendiliğinden seçili", () => {
  it("tek kalemli siparişte düğme baştan açık", async () => {
    render(order([line("l1")]));
    expect(await woButton()).toBeEnabled();
  });

  it("basınca o kalemle iş emri başlar", async () => {
    const onCreate = render(order([line("l1")]));
    fireEvent.click(await woButton());
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate.mock.calls[0]?.[0]).toHaveLength(1);
  });

  it("biri sevk edilmiş iki kalemde açık olan tek kalem seçili gelir", async () => {
    render(order([line("l1", { shippedQty: 1000 }), line("l2")], "PARTIAL_SHIPPED"));
    expect(await woButton()).toBeEnabled();
  });

  it("iki açık kalemde seçim yine kullanıcıda (düğme kapalı)", async () => {
    render(order([line("l1"), line("l2", { colorId: "d" })]));
    expect(await woButton()).toBeDisabled();
  });
});
