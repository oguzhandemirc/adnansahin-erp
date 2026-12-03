// Sipariş yan paneli sadeleştirmesi (panel 1.3.27, 2026-12-03 kullanıcı: "birbirini tekrar etmesin,
// elzem bir şey eksik olmasın, tablo gibi sıralı olsun"). Bekçi iki yönlü:
//  (1) elzem bilgi kaybolmaz: sipariş no, müşteri, durum rozeti, açık metre, termin görünür;
//  (2) aynı bilgi iki kez basılmaz: sevk miktarı yalnız künyede (rozet parantezsiz), İE numarası yalnız
//      "Bağlı İş Emirleri"nde (kalemde çip yok), açıklama paragrafları ⓘ arkasında.
// Negatif sonda (kırmızı görüldü): künyeden Müşteri/Açık satırı silinince, rozet `SevkCell`e
// (parantezli metin) dönünce ve kaleme `OrderLineWoChips` geri eklenince ilgili vaka ❌.
import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { OrderDetailSheet } from "./OrderDetailSheet";
import type { Order, OrderLine } from "./types";

vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: () => true }) }));
vi.mock("./service", () => ({ orderService: { getById: vi.fn(() => new Promise(() => {})), manualClose: vi.fn() } }));
vi.mock("@/pages/Operations/Returns/service", () => ({ returnsService: { summaryForOrder: vi.fn(() => new Promise(() => {})) } }));
vi.mock("@/pages/Operations/WorkOrders/CoveragePanel", () => ({ CoveragePanel: () => null }));
vi.mock("./OrderShipmentsCard", () => ({ OrderShipmentsCard: () => null }));
// Nerede kartı yalnız aldığı `showSevk` ile işaretlenir (kartın kendi içi OrderNeredeCard.test.tsx'te).
vi.mock("./OrderNeredeCard", () => ({
  OrderNeredeCard: (p: { showSevk?: boolean }) => (
    <div data-testid="nerede-mock" data-show-sevk={String(p.showSevk ?? true)} />
  ),
}));
vi.mock("@/components/RecordInfoButton", () => ({ RecordInfoButton: () => null }));
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useOpenTarget: () => vi.fn() }));

const LINE = {
  id: "l1",
  itemId: "x",
  colorId: "c",
  quantity: 6000,
  shippedQty: 4461.5,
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
  workOrderLinks: [{ workOrderId: "w1", workOrder: { id: "w1", workOrderNumber: "IE0909260007", status: "COMPLETED" } }],
} as unknown as OrderLine;

const ORDER = {
  id: "o1",
  orderNumber: "SIP0109260026",
  status: "PARTIAL_SHIPPED",
  shippedQty: 4461.5,
  customerId: "c1",
  customer: { id: "c1", code: "MUS17", name: "SOFİA HOME" },
  branch: null,
  currency: "TRY",
  orderDate: "2026-09-01T12:00:00Z",
  deadline: "2027-09-01T12:00:00Z",
  completedAt: null,
  manualCloseReason: null,
  sevk: { kind: "PARTIAL", text: "Bir kısmı gönderildi (4.461,5 / 6.000 m)", shipped: 4461.5, requested: 6000, unit: "MT" },
  lines: [LINE],
  createdAt: "2026-09-01T12:00:00Z",
  updatedAt: "2026-10-21T11:00:00Z",
} as unknown as Order;

const render = (o: Order = ORDER) =>
  renderWithProviders(<OrderDetailSheet order={o} open onOpenChange={() => {}} onCreateWorkOrder={() => {}} onEdit={() => {}} />);

describe("OrderDetailSheet — elzem bilgi görünür", () => {
  it("sipariş no, müşteri, durum rozeti, açık metre ve termin", async () => {
    render();
    expect(await screen.findByText("SIP0109260026")).toBeInTheDocument();
    expect(screen.getByTestId("kunye-musteri").textContent).toContain("SOFİA HOME");
    expect(screen.getByText("Bir kısmı gönderildi")).toBeInTheDocument();
    expect(screen.getByTestId("kunye-acik").textContent).toContain("1.538,5 m");
    expect(screen.getByTestId("kunye-termin").textContent).toContain("01.09.2027");
  });

  it("kumaş · renk · en künyenin kimlik bandında", async () => {
    render();
    const kunye = await screen.findByTestId("order-kunye");
    expect(within(kunye).getByText("2024")).toBeInTheDocument();
    expect(within(kunye).getByText("55-BEYAZ")).toBeInTheDocument();
    expect(within(kunye).getByText("330 cm")).toBeInTheDocument();
  });

  it("iptal siparişte iptal tarihi ve sebebi künyede", async () => {
    render({ ...ORDER, status: "CANCELLED", cancelledAt: "2026-12-02T15:36:00Z", cancelReason: "müşteri vazgeçti" } as Order);
    expect(await screen.findByText("Sebep: müşteri vazgeçti")).toBeInTheDocument();
    expect(screen.getByText("İptal")).toBeInTheDocument();
  });
});

describe("OrderDetailSheet — tekrar yok", () => {
  it("sevk miktarı bir kez: rozet parantezsiz, sayı yalnız Sevk edilen satırında", async () => {
    render();
    await screen.findByTestId("kunye-sevk");
    expect(screen.queryByText(/Bir kısmı gönderildi \(/)).toBeNull();
    expect(screen.getAllByText(/4\.461,5 m/)).toHaveLength(1);
  });

  it("Nerede kartının 'Müşteriye: …' sevk satırı yan panelde kapalı (sevk künyede yazılı)", async () => {
    render();
    expect(await screen.findByTestId("nerede-mock")).toHaveAttribute("data-show-sevk", "false");
  });

  it("iş emri numarası yalnız Bağlı İş Emirleri kartında (kalemde çip yok)", async () => {
    render();
    expect(await screen.findByText(/Bağlı İş Emirleri/)).toBeInTheDocument();
    expect(screen.getAllByText("IE0909260007")).toHaveLength(1);
  });

  it("açıklama paragrafı yok: iş emri seçimi ve manuel kapat açıklaması ⓘ'de", async () => {
    render();
    await screen.findByTestId("order-kunye");
    expect(screen.queryByText(/Uyumsuz kalemler otomatik gri olur/)).toBeNull();
    expect(screen.queryByText(/eksik sevkiyat olsa bile/)).toBeNull();
    expect(screen.getByRole("button", { name: /Uyumsuz kalemler otomatik gri olur/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /eksik sevkiyat olsa bile/ })).toBeInTheDocument();
  });
});
