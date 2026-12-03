// =============================================================================
// BEKÇİ — SEVKİYATI SONRADAN SİPARİŞE BAĞLA (panel düğmesi + modal)
// =============================================================================
// ⭐ NEDEN VAR (2026-12-03 saha olayı): mal siparişsiz sevk edildi, panelde
//    sonradan siparişe bağlamanın yolu yoktu; uç canlıda elle çağrıldı.
// ⭐ ÖLÇÜLEN: (1) siparişsiz + yetkili → düğme var; (2) iptal sevkiyatta,
//    siparişi olan sevkiyatta ya da `shipping:write` yokken düğme yok;
//    (3) önizleme 0 m → onay KAPALI + nedeni yazılı; (4) onay → doğru uç,
//    doğru gövde (`{ orderIds, expectedOrderIds }`, boş orderIds asla gitmez);
//    (5) 409 SHIPMENT_ORDERS_CHANGED → kısa mesaj + detay yenilenir.
// NEGATİF SONDA (koşuldu, kırmızı görüldü): `canLinkOrders`tan CANCELLED
// koşulu düşürülünce (2) kırmızı; `zero` kapısı kaldırılınca (3) kırmızı.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { ShipmentDetail } from "../types";
import { ShipmentDetailMeta } from "./ShipmentDetailMeta";
import { LinkOrdersDialog, LINK_ORDERS_NOTE } from "./LinkOrdersDialog";

const get = vi.fn();
const post = vi.fn();
let perms: string[] = ["shipping:write"];

vi.mock("@/services/apiClient", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({
    hasPermission: (p: string) => perms.includes(p),
    hasAnyPermission: (ps: string[]) => ps.some((p) => perms.includes(p)),
    hasAllPermissions: (ps: string[]) => ps.every((p) => perms.includes(p)),
  }),
}));
vi.mock("../DispatchNoteEditor", () => ({ DispatchNoteEditor: () => null }));
vi.mock("../ManualSackCountEditor", () => ({ ManualSackCountEditor: () => null }));

function shipment(over: Partial<ShipmentDetail> = {}): ShipmentDetail {
  return {
    id: "sh1", shipmentNo: "SV-0042", status: "DISPATCHED", defterBoslugu: null,
    destination: "DOMESTIC", procedureCode: null, dispatchNote: null, manualSackCount: null,
    plateNumber: null, driverName: null, carrier: null, dispatchedAt: null,
    customer: { id: "c1", code: "C1", name: "Metro" }, branch: null,
    orders: [], rolls: [], swatches: [],
    sacks: [{ id: "s1" }, { id: "s2" }] as unknown as ShipmentDetail["sacks"],
    returnedRolls: [],
    summary: { rollCount: 4, swatchCount: 0, totalMeters: 400, sackCount: 2, totalKg: 0, returnedCount: 0, returnedMeters: 0 },
    ...over,
  } as ShipmentDetail;
}

const OPEN_ORDER = {
  order: { id: "o1", orderNumber: "SP-100", status: "OPEN", deadline: null, customer: { id: "c1", name: "Metro" }, branch: null },
  lines: [{ lineId: "l1", item: { id: "i1", code: "K1", name: "Kumaş" }, color: null, width: 150, customerItemName: null,
    customerColorName: null, requested: 500, shipped: 0, openQty: 500, warehouseAvailable: 0, covered: false }],
};

function previewWith(allocated: number) {
  return {
    sacks: [], warnings: [],
    lines: [{ lineId: "l1", orderNumber: "SP-100", item: "Kumaş", color: null, width: 150, need: 500, allocated }],
    totals: { totalMeters: 400, sackCount: 2, surplusMeters: 400 - allocated },
  };
}

function wireApi(allocated: number) {
  get.mockImplementation((url: string) =>
    url.startsWith("/api/shipping/open-orders")
      ? Promise.resolve({ data: { success: true, data: [OPEN_ORDER] } })
      : Promise.reject(new Error(`beklenmeyen GET ${url}`)),
  );
  post.mockImplementation((url: string) => {
    if (url === "/api/shipping/shipments/preview") return Promise.resolve({ data: { success: true, data: previewWith(allocated) } });
    if (url === "/api/shipping/shipments/sh1/orders") return Promise.resolve({ data: { success: true, data: { shipmentId: "sh1", orderIds: ["o1"] } } });
    return Promise.reject(new Error(`beklenmeyen POST ${url}`));
  });
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  perms = ["shipping:write"];
});

describe("Sevkiyat detayı — Siparişe bağla düğmesi", () => {
  it("① siparişsiz sevk edilmiş sevkiyatta, shipping:write ile düğme görünür", () => {
    renderWithProviders(<ShipmentDetailMeta d={shipment()} />);
    expect(screen.getByRole("button", { name: /Siparişe bağla/ })).toBeInTheDocument();
  });

  it("② iptal sevkiyatta görünmez", () => {
    renderWithProviders(<ShipmentDetailMeta d={shipment({ status: "CANCELLED" })} />);
    expect(screen.queryByRole("button", { name: /Siparişe bağla/ })).toBeNull();
  });

  it("② siparişi olan sevkiyatta ve yetkisiz kullanıcıda görünmez", () => {
    const withOrder = shipment({ orders: [{ orderId: "o9", orderNumber: "SP-9", deadline: null, lines: [] }] as unknown as ShipmentDetail["orders"] });
    const { unmount } = renderWithProviders(<ShipmentDetailMeta d={withOrder} />);
    expect(screen.queryByRole("button", { name: /Siparişe bağla/ })).toBeNull();
    unmount();
    perms = ["shipping:read"];
    renderWithProviders(<ShipmentDetailMeta d={shipment()} />);
    expect(screen.queryByRole("button", { name: /Siparişe bağla/ })).toBeNull();
  });
});

describe("LinkOrdersDialog", () => {
  it("③ önizleme 0 m iken onay kapalı ve nedeni yazılı", async () => {
    wireApi(0);
    const user = userEvent.setup();
    renderWithProviders(<LinkOrdersDialog d={shipment()} open onOpenChange={() => {}} />);
    expect(screen.getByRole("button", { name: /^Bağla/ })).toBeDisabled();
    await user.click(await screen.findByRole("checkbox"));
    expect(await screen.findByText(/0 m yazılacak/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Bağla/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: LINK_ORDERS_NOTE })).toBeInTheDocument();
    expect(post).not.toHaveBeenCalledWith("/api/shipping/shipments/sh1/orders", expect.anything());
  });

  it("④ onayda doğru uç doğru gövdeyle çağrılır; önizleme sevkiyatın çuvallarıyla", async () => {
    wireApi(320);
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<LinkOrdersDialog d={shipment()} open onOpenChange={onOpenChange} />);
    await user.click(await screen.findByRole("checkbox"));
    const confirm = await screen.findByRole("button", { name: "Bağla (320 m)" });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(post).toHaveBeenCalledWith("/api/shipping/shipments/preview", {
      sackIds: ["s1", "s2"], customerId: "c1", orderIds: ["o1"], includeProducedFor: true,
    });
    await user.click(confirm);
    // `expectedOrderIds` = açılışta görülen mevcut küme (siparişsiz sevkiyat → boş).
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/shipping/shipments/sh1/orders", { orderIds: ["o1"], expectedOrderIds: [] }),
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("⑤ 409 SHIPMENT_ORDERS_CHANGED → kısa mesaj + detay yenilenir, diyalog açık kalır", async () => {
    wireApi(320);
    post.mockImplementation((url: string) => {
      if (url === "/api/shipping/shipments/preview") return Promise.resolve({ data: { success: true, data: previewWith(320) } });
      return Promise.reject({ response: { status: 409, data: { message: "Küme değişti", details: { code: "SHIPMENT_ORDERS_CHANGED" } } } });
    });
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<LinkOrdersDialog d={shipment()} open onOpenChange={onOpenChange} />);
    await user.click(await screen.findByRole("checkbox"));
    const confirm = await screen.findByRole("button", { name: "Bağla (320 m)" });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    expect(await screen.findByText("Sevkiyat değişti, yenileyin.", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["shipment-detail", "sh1"] });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    invalidate.mockRestore();
  });
});
