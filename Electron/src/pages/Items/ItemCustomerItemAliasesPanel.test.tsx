// Kumaş kartı "Müşteri Kumaş Adları": bütün müşterilerin bu kumaşa verdiği ad · cari kartıyla AYNI uca yazar/siler ·
// kullanımda olmayan kumaşta ekleme yok · pasif müşterinin adı salt okunur ama silinebilir · sekme kumaş kartında çizilir.
// Negatif sondalar (kırmızı görüldü): upsert'te customerId/itemId yer değişince ekleme vakası ❌; onSave'deki
// isActive kontrolü silinince pasif müşteri vakası ❌; ItemCardTabs'tan sekme silinince sekme vakası ❌.
// Seçici stub'dır: gerçek müşteri seçici ağ sorgusu atar (test hermetik kalsın).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { customerAliasService } from "@/pages/Customers/aliasService";
import { ItemCustomerItemAliasesPanel } from "./ItemCustomerItemAliasesPanel";
import { ItemCardTabs } from "./ItemCardTabs";
import type { Item } from "./types";

let perms: string[] = [];
vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: (p: string) => perms.includes(p) }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/forms/CustomerPickerField", () => ({
  CustomerPickerField: ({ onChange }: { onChange: (id: string | null) => void }) => (
    <button type="button" onClick={() => onChange("c")}>stub-müşteri-c</button>
  ),
}));
vi.mock("@/pages/Customers/aliasService", async (orig) => ({
  ...(await orig<typeof import("@/pages/Customers/aliasService")>()),
  customerAliasService: {
    listItemAliasesByItem: vi.fn(),
    upsertItemAlias: vi.fn(),
    deleteItemAlias: vi.fn(),
  },
}));

const svc = vi.mocked(customerAliasService);
const row = (cid: string, name: string, alias: string, isActive = true) => ({
  id: `${cid}-x`,
  customerId: cid,
  itemId: "x",
  alias,
  createdAt: "",
  updatedAt: "",
  customer: { id: cid, code: cid.toUpperCase(), name, isActive },
});
const ITEM = { id: "x", name: "GENİŞ ALP SADE", lifecycle: "ACTIVE" as const };

beforeEach(() => {
  vi.clearAllMocks();
  perms = ["customer-alias:read", "customer-alias:write"];
  svc.listItemAliasesByItem.mockResolvedValue({ success: true, data: [row("b", "B Konfeksiyon", "KUM"), row("a", "A Tekstil", "AKTOS")] });
  svc.upsertItemAlias.mockResolvedValue({ success: true, data: { id: "n", customerId: "c", itemId: "x", alias: "YENİ" } });
  svc.deleteItemAlias.mockResolvedValue({ success: true, data: undefined });
});

describe("ItemCustomerItemAliasesPanel", () => {
  it("bütün müşterilerin adını müşteri adına göre listeler", async () => {
    renderWithProviders(<ItemCustomerItemAliasesPanel item={ITEM} />);
    expect(await screen.findByDisplayValue("AKTOS")).toBeInTheDocument();
    expect(svc.listItemAliasesByItem).toHaveBeenCalledWith("x");
    const adlar = screen.getAllByLabelText("Müşterideki ad").map((el) => (el as HTMLInputElement).value);
    expect(adlar).toEqual(["AKTOS", "KUM"]);
  });

  it("müşteri + ad → bu kumaş için cari kartının ucuna yazar", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ItemCustomerItemAliasesPanel item={ITEM} />);
    await screen.findByDisplayValue("KUM");
    expect(screen.getByRole("button", { name: /Ekle/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "stub-müşteri-c" }));
    await user.type(screen.getByLabelText("Müşterideki kumaş adı"), "YENİ");
    await user.click(screen.getByRole("button", { name: /Ekle/ }));
    await waitFor(() => expect(svc.upsertItemAlias).toHaveBeenCalledWith("c", "x", "YENİ"));
  });

  it("satırdaki adı düzeltir ve onayla siler", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ItemCustomerItemAliasesPanel item={ITEM} />);
    const input = await screen.findByDisplayValue("KUM");
    const li = input.closest("li")!;
    await user.clear(input);
    await user.type(input, "KUMSAL");
    await user.click(within(li).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(svc.upsertItemAlias).toHaveBeenCalledWith("b", "x", "KUMSAL"));
    await user.click(within(li).getByRole("button", { name: "Sil" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("B Konfeksiyon");
    await user.click(within(dialog).getByRole("button", { name: "Sil" }));
    await waitFor(() => expect(svc.deleteItemAlias).toHaveBeenCalledWith("b", "x"));
  });

  it("kullanımda olmayan kumaşta ekleme yok, adlar salt okunur", async () => {
    renderWithProviders(<ItemCustomerItemAliasesPanel item={{ ...ITEM, lifecycle: "PHASE_OUT" }} />);
    expect(await screen.findByDisplayValue("AKTOS")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /Ekle/ })).toBeNull();
    expect(screen.getByText(/yeni ad eklenemez/)).toBeInTheDocument();
  });

  it("pasif müşterinin adı salt okunur ama silinebilir", async () => {
    svc.listItemAliasesByItem.mockResolvedValue({ success: true, data: [row("a", "A Tekstil", "AKTOS", false), row("b", "B Konfeksiyon", "KUM")] });
    renderWithProviders(<ItemCustomerItemAliasesPanel item={ITEM} />);
    expect(await screen.findByDisplayValue("AKTOS")).toHaveAttribute("readonly");
    expect(screen.getByDisplayValue("KUM")).not.toHaveAttribute("readonly");
    expect(screen.getAllByRole("button", { name: "Sil" })).toHaveLength(2);
  });

  it("yazma izni yoksa ekleme satırı ve Sil yok", async () => {
    perms = ["customer-alias:read"];
    renderWithProviders(<ItemCustomerItemAliasesPanel item={ITEM} />);
    expect(await screen.findByDisplayValue("AKTOS")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /Ekle/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sil" })).toBeNull();
  });

  it("⭐ liste yüklenemezse 'ad verilmemiş' DEMEZ, ekleme satırı kapalı; 'Tekrar dene' yeniden ister", async () => {
    // Negatif sonda (kırmızı görüldü): `q.isError` dalı ya da AddRow'daki `q.isSuccess` kapısı kaldırılınca bu vaka ❌.
    svc.listItemAliasesByItem.mockRejectedValueOnce(new Error("404"));
    const user = userEvent.setup();
    renderWithProviders(<ItemCustomerItemAliasesPanel item={ITEM} />);
    expect(await screen.findByText("Yüklenemedi")).toBeInTheDocument();
    expect(screen.queryByText(/müşteriye özel ad verilmemiş/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Ekle/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByDisplayValue("AKTOS")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ekle/ })).toBeInTheDocument();
    expect(svc.listItemAliasesByItem).toHaveBeenCalledTimes(2);
  });
});

describe("ItemCardTabs — Müşteri Kumaş Adları", () => {
  it("kumaş kartında sekme çizilir ve açılınca bu kumaşın adlarını listeler", async () => {
    const user = userEvent.setup();
    const fabric = { id: "x", name: "X", itemType: "FABRIC", isActive: true, allowedColors: [] } as unknown as Item;
    renderWithProviders(<ItemCardTabs item={fabric}><div>form</div></ItemCardTabs>);
    await user.click(screen.getByRole("tab", { name: "Müşteri Kumaş Adları" }));
    expect(await screen.findByDisplayValue("AKTOS")).toBeInTheDocument();
  });
});
