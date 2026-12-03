// =============================================================================
// BEKÇİ — Cariler listesi: satır tıklaması ve 👁 "Cari özeti"ni açar · kalem düzenlemeyi açar ·
// özetteki "Düzenle" özeti kapatıp aynı carinin formunu açar
// =============================================================================
// Negatif sonda (kırmızı görüldü): CrudPage'de `onRowClick` ve göz düğmesi kaldırılınca ① ② ④ ❌, ③ ✓.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { CustomersPage } from "./CustomersPage";
import type { Customer } from "./types";

const customer = {
  id: "c1", code: "MUS1", name: "Örnek Tekstil", taxNumber: null, type: "CUSTOMER", isCustomerRole: true,
  isSupplierRole: false, isSubcontractorRole: false, exportCode: null, address: null, city: null, district: null,
  country: null, contactName: null, contactPhone: null, email: null, notes: null, isActive: true, createdAt: "", updatedAt: "",
} as Customer;

vi.mock("./service", () => ({
  customerService: {
    listCursor: () => Promise.resolve({ success: true, data: [customer], pagination: { nextCursor: null, hasMore: false, limit: 50 } }),
    getAll: vi.fn(), getById: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), hardRemove: vi.fn(), restore: vi.fn(),
  },
}));
vi.mock("./CustomerFormDialog", () => ({
  CustomerFormDialog: (p: { open: boolean; initial?: Customer | null }) => (p.open ? <div data-testid="cari-form">form:{p.initial?.id ?? "yeni"}</div> : null),
}));
vi.mock("./summary/CustomerOverviewDialog", () => ({
  CustomerOverviewDialog: (p: { customer: Customer | null; onEdit?: (c: Customer) => void }) =>
    p.customer ? (
      <div data-testid="cari-ozet">
        özet:{p.customer.id}
        <button type="button" onClick={() => p.onEdit?.(p.customer!)}>
          özetten düzenle
        </button>
      </div>
    ) : null,
}));
vi.mock("./CustomerFinanceSection", () => ({ useCustomerFinanceAccess: () => ({ enabled: false, canRead: false, canWrite: false }) }));
vi.mock("@/components/import/ImportDialog", () => ({ ImportDialog: () => null }));
vi.mock("@/components/merge/MergeDialog", () => ({ MergeDialog: () => null }));
let perms = new Set<string>();
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({ hasPermission: (p: string) => perms.has(p), hasAnyPermission: (ps: string[]) => ps.some((p) => perms.has(p)), hasAllPermissions: (ps: string[]) => ps.every((p) => perms.has(p)) }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/providers/PreferencesProvider", () => ({ usePreferences: () => ({ prefs: { density: "comfortable" }, setPreference: vi.fn() }) }));

const row = async () => (await screen.findByText("Örnek Tekstil")).closest("tr")!;

beforeEach(() => {
  perms = new Set(["customer:write"]);
});

describe("CustomersPage — Cari özeti", () => {
  it("⭐ ① satıra (cari adına) tıklamak özeti açar, formu açmaz", async () => {
    renderWithProviders(<CustomersPage />);
    await userEvent.click(await screen.findByText("Örnek Tekstil"));
    expect(await screen.findByTestId("cari-ozet")).toHaveTextContent("özet:c1");
    expect(screen.queryByTestId("cari-form")).toBeNull();
  });

  it("⭐ ② göz düğmesi özeti açar — yazma izni olmayan kullanıcıda da", async () => {
    perms = new Set();
    renderWithProviders(<CustomersPage />);
    await userEvent.click(within(await row()).getByRole("button", { name: "Cari özeti" }));
    expect(await screen.findByTestId("cari-ozet")).toHaveTextContent("özet:c1");
    expect(within(await row()).queryByRole("button", { name: "Düzenle" })).toBeNull();
  });

  it("⭐ ③ kalem düzenleme formunu açar, özeti açmaz", async () => {
    renderWithProviders(<CustomersPage />);
    await userEvent.click(within(await row()).getByRole("button", { name: "Düzenle" }));
    expect(await screen.findByTestId("cari-form")).toHaveTextContent("form:c1");
    expect(screen.queryByTestId("cari-ozet")).toBeNull();
  });

  it("⭐ ④ özetteki Düzenle özeti kapatır, aynı carinin formunu açar", async () => {
    renderWithProviders(<CustomersPage />);
    await userEvent.click(within(await row()).getByRole("button", { name: "Cari özeti" }));
    await userEvent.click(await screen.findByRole("button", { name: "özetten düzenle" }));
    expect(await screen.findByTestId("cari-form")).toHaveTextContent("form:c1");
    expect(screen.queryByTestId("cari-ozet")).toBeNull();
  });
});
