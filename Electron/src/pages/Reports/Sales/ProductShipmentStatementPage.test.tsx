// =============================================================================
// BEKÇİ — Ürün Sevk Ekstresi sayfası + kumaş kartı "Sevkler" sekmesi (2026-12-03)
// =============================================================================
// §1 veri basılır: müşteri kırılımı, ekstre satırı, "Doğrudan" işareti, eni boş satırda "—", toplam satırı.
// §2 müşteri satırına tıklama süzgeci kurar: bir sonraki istek `customerId` taşır.
// §3 `rowsOmitted > 0` → "en yeni 2000 satır" uyarısı; 0 iken yok.
// §4 sekme: istek `itemId`=bu kumaş ile gider; "Raporda aç" raporu `?itemId=` ile YENİ sekmede açar.
// §5 sekme kapısı: `report:sales` yok ya da rapor kapalı → "Sevkler" sekmesi çizilmez.
// §8 sekme: kumaş sunucu seçeneklerinde yoksa süzgeç şerhi ham UUID değil kartın bildiği `item.name`i basar.
// =============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OperationsVisibilityContext } from "@/pages/Operations/tile-config";
import type { ProductShipmentStatement } from "./productShipmentStatement";

const STATEMENT = (rowsOmitted = 0): ProductShipmentStatement => ({
  summary: { rollCount: 7, qty: 1234.5, returnedRollCount: 1, returnedQty: 50, shipmentCount: 3, customerCount: 2, rowCount: 3 },
  byCustomer: [
    { customerId: "c1", customerName: "Acme Tekstil", customerCode: "C001", rollCount: 5, qty: 1000, returnedRollCount: 1, returnedQty: 50, shipmentCount: 2 },
    { customerId: "c2", customerName: "Beta Konfeksiyon", customerCode: null, rollCount: 2, qty: 234.5, returnedRollCount: 0, returnedQty: 0, shipmentCount: 1 },
  ],
  rows: [
    { date: "2026-11-02T09:00:00.000Z", sourceKind: "SHIPMENT", sourceId: "s1", docNo: "SVK-0001", customerId: "c1", customerName: "Acme Tekstil", customerCode: "C001", itemId: "x", itemCode: "K-10", itemName: "Poplin", colorId: "r1", colorCode: "R1", colorName: "Lacivert", width: "152.5", rollCount: 5, qty: 1000, returnedRollCount: 1, returnedQty: 50 },
    { date: "2026-11-05T09:00:00.000Z", sourceKind: "DIRECT", sourceId: "d1", docNo: "DS-0009", customerId: "c2", customerName: "Beta Konfeksiyon", customerCode: null, itemId: "x", itemCode: "K-10", itemName: "Poplin", colorId: null, colorCode: null, colorName: null, width: null, rollCount: 2, qty: 234.5, returnedRollCount: 0, returnedQty: 0 },
  ],
  rowsOmitted,
});

let omitted = 0;
const get = vi.fn(async (_url: string) => ({
  data: { success: true, data: STATEMENT(omitted), range: { from: "2026-09-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" }, meta: { secenekler: { customerId: [{ id: "c1", ad: "Acme Tekstil" }], itemId: [{ id: "x", ad: "Poplin" }], colorId: [], width: [{ code: "152.5", ad: "152.5 cm" }] } } },
}));
let perms = ["report:sales", "customer-alias:read"];
let reportOpen = true;
const openTab = vi.fn();
vi.mock("@/services/apiClient", () => ({ default: { get: (url: string) => get(url), post: vi.fn(), patch: vi.fn() } }));
vi.mock("@/pages/Operations/useOperationsVisibility", () => ({
  useOperationsVisibilityContext: (): OperationsVisibilityContext => ({ shipmentConfirmationEnabled: false, depoMultiEnabled: false, devereEnabled: true, dokumaEnabled: true, financeEnabled: true, productionEnabled: true, ticaretEnabled: true, iplikEnabled: true, reportsClosedKeys: [], isReportOpen: () => reportOpen, flagsReady: true, flagsFailed: false }),
}));
vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ isAdmin: false, hasPermission: (p: string) => perms.includes(p), hasAnyPermission: () => true, hasAllPermissions: () => true }) }));
vi.mock("@/hooks/useFavorites", () => ({ useFavorites: () => ({ favorites: [], isFavorite: () => false, toggleFavorite: vi.fn(), reorderFavorites: vi.fn() }) }));
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useDrillTarget: () => ({ onClick: () => {}, onAuxClick: () => {}, onContextMenu: () => {} }), useTabTarget: () => ({ onClick: () => {} }) }));
vi.mock("@/store/tabs", () => ({ useTabsStore: (sel: (s: { openTab: typeof openTab }) => unknown) => sel({ openTab }) }));
// Ad sekmeleri kendi uçlarına gider; bu bekçinin konusu değil.
vi.mock("@/pages/Items/ItemCustomerItemAliasesPanel", () => ({ ItemCustomerItemAliasesPanel: () => null }));
vi.mock("@/pages/Items/ItemCustomerColorAliasesPanel", () => ({ ItemCustomerColorAliasesPanel: () => null }));
// Cari özeti kendi uçlarına gider; burada yalnız hangi cariyle açıldığı sınanır.
// Ekstredeki "Özet" Cariler listesinin büyük penceresini açar (2026-12-04); pencerenin içi kendi testinde.
vi.mock("@/pages/Customers/summary/CustomerOverviewDialog", () => ({
  CustomerOverviewDialog: ({ customer }: { customer: { id: string; name: string } | null }) =>
    customer ? <div role="dialog" data-testid="cari-ozet">özet:{customer.id} {customer.name}</div> : null,
}));
import { ProductShipmentStatementPage } from "./ProductShipmentStatementPage";
import { ItemShipmentsPanel } from "@/pages/Items/ItemShipmentsPanel";
import { ITEM_SHIPMENTS_TAB, ItemCardTabs } from "@/pages/Items/ItemCardTabs";
import type { Item } from "@/pages/Items/types";

function renderAt(ui: ReactElement, url = "/reports/sales/product-shipment-statement") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter></QueryClientProvider>);
}
const reportCalls = () => get.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/api/reports/sales/product-shipment-statement"));
const lastQuery = () => new URLSearchParams(reportCalls().at(-1)?.split("?")[1] ?? "");

beforeEach(() => {
  get.mockClear();
  openTab.mockClear();
  omitted = 0;
  perms = ["report:sales", "customer-alias:read"];
  reportOpen = true;
});

describe("ProductShipmentStatementPage", () => {
  it("⭐ §1 özet, müşteri kırılımı ve ekstre basılır; doğrudan sevk işaretli, eni boş satır '—'", async () => {
    renderAt(<ProductShipmentStatementPage />);
    const ekstre = (await screen.findByText("SVK-0001")).closest("table")!;
    expect(within(ekstre).getByText("DS-0009")).toBeInTheDocument();
    expect(within(ekstre).getByText("Doğrudan")).toBeInTheDocument();
    expect(within(ekstre).getByText("152,5")).toBeInTheDocument();
    const direktSatir = within(ekstre).getByText("DS-0009").closest("tr")!;
    expect(within(direktSatir).getAllByText("—").length).toBeGreaterThanOrEqual(2); // renk + en
    expect(within(ekstre).getByText("TOPLAM")).toBeInTheDocument();
    expect(screen.getByText("Toplam metre (brüt)")).toBeInTheDocument();
    expect(screen.getByText(/Metreler brüttür; iade düşülmez/)).toBeInTheDocument();
    expect(screen.queryByText(/en yeni 2000 satır/)).toBeNull();
  });

  it("⭐ §2 müşteri satırına tıklayınca o müşteriye süzülür (istek customerId taşır)", async () => {
    const user = userEvent.setup();
    renderAt(<ProductShipmentStatementPage />);
    await screen.findByText("SVK-0001");
    const musteriTablo = screen.getByText("Müşteri bazında").closest("div.overflow-hidden") as HTMLElement;
    await user.click(within(musteriTablo).getByText("Beta Konfeksiyon"));
    await waitFor(() => expect(lastQuery().get("customerId")).toBe("c2"));
  });

  it("⭐ §3 rowsOmitted > 0 ise uyarı ve toplam satırı tüm kümeyi söyler", async () => {
    omitted = 345;
    renderAt(<ProductShipmentStatementPage />);
    expect(await screen.findByText(/Ekstrede en yeni 2000 satır gösteriliyor; 345 eski satır daha var/)).toBeInTheDocument();
    expect(screen.getByText("TOPLAM (tüm küme)")).toBeInTheDocument();
  });

  it("⭐ §6 'Özet' o carinin özetini pencerede açar ve raporu süzmez", async () => {
    const user = userEvent.setup();
    renderAt(<ProductShipmentStatementPage />);
    await screen.findByText("SVK-0001");
    const cagriSayisi = reportCalls().length;
    await user.click(screen.getByRole("button", { name: "Beta Konfeksiyon cari özetini aç" }));
    expect(await screen.findByTestId("cari-ozet")).toHaveTextContent("özet:c2");
    expect(screen.getByRole("dialog")).toHaveTextContent("Beta Konfeksiyon");
    expect(reportCalls().length).toBe(cagriSayisi);
    expect(lastQuery().get("customerId")).toBeNull();
  });
});

describe("Kumaş kartı — Sevkler sekmesi", () => {
  it("⭐ §4 istek bu kumaşın itemId'siyle gider; 'Raporda aç' raporu itemId süzgeciyle yeni sekmede açar", async () => {
    const user = userEvent.setup();
    renderAt(<ItemShipmentsPanel item={{ id: "x", name: "Poplin" }} />, "/items");
    await screen.findByText("SVK-0001");
    expect(lastQuery().get("itemId")).toBe("x");
    expect(lastQuery().get("dateFrom")).toBeTruthy();
    // Kumaş seçicisi kilitli → çizilmez; renk/en/müşteri seçicileri açık.
    expect(document.getElementById("sales-product-shipment-statement-itemId")).toBeNull();
    expect(document.getElementById("sales-product-shipment-statement-width")).not.toBeNull();
    expect(document.getElementById("sales-product-shipment-statement-customerId")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: /Raporda aç/ }));
    const [path, opts] = openTab.mock.calls[0]!;
    expect(String(path)).toMatch(/^\/reports\/sales\/product-shipment-statement\?itemId=x&dateFrom=/);
    expect(opts).toEqual({ forceNew: true });
  });

  it("⭐ §8 kumaş sunucu seçeneklerinde yoksa (pencerede sevk yok) şerh ham UUID değil kartın bildiği adı basar", async () => {
    // Negatif sonda (kırmızı görüldü): panelde `{ bilinen }` kaldırılınca şerh "Kumaş: —" olur, bu vaka ❌.
    const id = "3f2a1b4c-0000-4000-8000-00000000abcd";
    renderAt(<ItemShipmentsPanel item={{ id, name: "GENİŞ ALP" }} />, "/items");
    await screen.findByText("SVK-0001");
    expect(screen.getByText(/SÜZGEÇ — Kumaş: GENİŞ ALP\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(id);
  });

  it("⭐ §5 sekme izin + rapor kapısına bağlı", () => {
    const fabric = { id: "x", name: "Poplin", itemType: "FABRIC", isActive: true, allowedColors: [] } as unknown as Item;
    const { unmount } = renderAt(<ItemCardTabs item={fabric}><div>form</div></ItemCardTabs>, "/items");
    expect(screen.getByRole("tab", { name: "Sevkler" })).toBeInTheDocument();
    unmount();
    reportOpen = false;
    const r2 = renderAt(<ItemCardTabs item={fabric}><div>form</div></ItemCardTabs>, "/items");
    expect(screen.queryByRole("tab", { name: "Sevkler" })).toBeNull();
    r2.unmount();
    reportOpen = true;
    perms = ["customer-alias:read"];
    renderAt(<ItemCardTabs item={fabric}><div>form</div></ItemCardTabs>, "/items");
    expect(screen.queryByRole("tab", { name: "Sevkler" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Müşteri Kumaş Adları" })).toBeInTheDocument();
  });

  it("⭐ §7 'Sevkler' sekmesine geçiş diyaloğa bildirilir (kart o sekmede genişler)", async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();
    const fabric = { id: "x", name: "Poplin", itemType: "FABRIC", isActive: true, allowedColors: [] } as unknown as Item;
    renderAt(<ItemCardTabs item={fabric} onTabChange={onTabChange}><div>form</div></ItemCardTabs>, "/items");
    await user.click(screen.getByRole("tab", { name: "Sevkler" }));
    expect(onTabChange).toHaveBeenLastCalledWith(ITEM_SHIPMENTS_TAB);
    await user.click(screen.getByRole("tab", { name: "Bilgiler" }));
    expect(onTabChange).toHaveBeenLastCalledWith("info");
  });
});
