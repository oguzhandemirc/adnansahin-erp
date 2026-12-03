// =============================================================================
// BEKÇİ — Cariler listesinin "Cari özeti" penceresi: sabit başlık (künye + Düzenle) ·
// şerit · sekmeler (izinli olanlar) · satırdan kayda gidiş pencereyi kapatır
// =============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { Customer } from "../types";
import { CustomerOverviewDialog } from "./CustomerOverviewDialog";

const openTarget = vi.fn();
let perms = new Set<string>();
const access = { orders: true, shipping: true, returns: true, orderProfile: false, link: { orders: true, shipping: true, returns: true } };

vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useOpenTarget: () => openTarget }));
vi.mock("@/store/tabs", () => ({ useTabsStore: (sel: (s: unknown) => unknown) => sel({ openTab: vi.fn() }) }));
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({ hasPermission: (p: string) => perms.has(p), hasAnyPermission: (ps: string[]) => ps.some((p) => perms.has(p)), hasAllPermissions: () => false }),
}));

const ok = <T,>(data: T) => ({ data, isLoading: false, isError: false, refetch: vi.fn() });
const pg = { nextCursor: null, hasMore: false, limit: 10 };
vi.mock("./useCustomerSummary", () => ({
  useCustomerSummaryAccess: () => access,
  useCustomerSummaryQueries: () => ({
    stats: ok({ data: { totalCount: 7, totalOpenQty: 300 } }),
    orders: ok({ data: [{ id: "o1", orderNumber: "SIP-001", status: "APPROVED", orderDate: "2026-11-01T09:00:00Z", branch: null, shippedQty: 40, lines: [{ id: "l1", quantity: 100, unit: "MT", shippedQty: 40, cancelledAt: null, item: { id: "i1", code: "K1", name: "Penye" } }] }], pagination: pg }),
    open: ok({ data: [] }),
    shipments: ok({ data: [{ id: "s1", kind: "SHIPMENT", shipmentNo: "SVK-9", status: "DISPATCHED", dispatchedAt: "2026-11-02T10:00:00Z", branch: null, _count: { rolls: 3, returns: 0 }, totalMeters: 412.5, totalKg: 0 }], summary: { shipmentCount: 4, totalMeters: 1234.5, totalKg: 0 }, pagination: pg }),
    returns: ok({ data: [], summary: { count: 2, totalQty: 25 }, pagination: pg }),
    profile: ok({ data: [] }),
  }),
}));

const customer = {
  id: "c1", code: "MUS2611010001", name: "Örnek Tekstil A.Ş.", taxNumber: "1234567890", type: "CUSTOMER",
  isCustomerRole: true, isSupplierRole: false, isSubcontractorRole: false, exportCode: null, address: null,
  city: "İstanbul", district: "Bağcılar", country: null, contactName: "Ali Veli", contactPhone: "0212 000 00 00",
  email: null, notes: null, isActive: true, createdAt: "", updatedAt: "",
} as Customer;

beforeEach(() => {
  openTarget.mockReset();
  perms = new Set(["customer:write"]);
});

describe("CustomerOverviewDialog", () => {
  it("⭐ ① başlık künyesi + şerit + izinli sekmeler görünür; varsayılan sekme Siparişler", () => {
    renderWithProviders(<CustomerOverviewDialog customer={customer} onOpenChange={() => {}} onEdit={() => {}} />);
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByRole("heading", { name: "Örnek Tekstil A.Ş." })).toBeInTheDocument();
    expect(within(dlg).getByText("MUS2611010001")).toBeInTheDocument();
    const facts = within(dlg).getByTestId("overview-facts");
    expect(facts).toHaveTextContent("Bağcılar / İstanbul");
    expect(facts).toHaveTextContent("0212 000 00 00");
    expect(within(dlg).getByTestId("summary-strip")).toBeInTheDocument();
    expect(within(dlg).getByTestId("summary-tile-shipped")).toHaveTextContent(/1\.?234,5 m/);
    expect(within(dlg).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Siparişler7", "Sevkler4", "İadeler2"]);
    expect(within(dlg).getByRole("tab", { name: /Siparişler/ })).toHaveAttribute("data-state", "active");
    expect(within(dlg).getByText("SIP-001")).toBeInTheDocument();
  });

  it("⭐ ② Düzenle carinin kendisiyle onEdit'i çağırır; yazma izni yoksa düğme yok", async () => {
    const onEdit = vi.fn();
    const { unmount } = renderWithProviders(<CustomerOverviewDialog customer={customer} onOpenChange={() => {}} onEdit={onEdit} />);
    await userEvent.click(screen.getByRole("button", { name: "Düzenle" }));
    expect(onEdit).toHaveBeenCalledWith(customer);
    unmount();
    perms = new Set();
    renderWithProviders(<CustomerOverviewDialog customer={customer} onOpenChange={() => {}} onEdit={onEdit} />);
    expect(screen.queryByRole("button", { name: "Düzenle" })).toBeNull();
  });

  it("⭐ ③ sevk satırı sevkiyat detayına gider ve pencereyi kapatır; sipariş satırı ?focus= derin bağına", async () => {
    const onOpenChange = vi.fn();
    renderWithProviders(<CustomerOverviewDialog customer={customer} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByText("SIP-001"));
    expect(openTarget.mock.calls[0]?.[0]).toBe("/operations/orders?focus=o1");
    await userEvent.click(screen.getByRole("tab", { name: /Sevkler/ }));
    await userEvent.click(await screen.findByText("SVK-9"));
    expect(openTarget.mock.calls[1]?.[0]).toBe("/operations/shipments/s1");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("customer null → pencere kapalı", () => {
    renderWithProviders(<CustomerOverviewDialog customer={null} onOpenChange={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
