import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";

const listPickableRolls = vi.fn();
vi.mock("./pickable-rolls", () => ({ listPickableRolls: (...a: unknown[]) => listPickableRolls(...a) }));

import { RollPickerDialog, type RollPickerScope } from "./RollPickerDialog";

const flat = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, "");

const SCOPES: RollPickerScope[] = [
  { key: "raw", label: "Ham Stok", filters: { "filter[rollScope]": "RAW_STOCK" } },
  { key: "fin", label: "Bitmiş Depo", filters: { "filter[status]": "WAREHOUSE" } },
];
const R1 = { id: "r1", barcode: "B-1", itemName: "PATOS", colorName: null, qty: 100, warehouseId: null, status: "STOCK" };
const R2 = { id: "r2", barcode: "B-2", itemName: "POLAR", colorName: null, qty: 40, warehouseId: null, status: "STOCK" };
const R3 = { id: "r3", barcode: "B-3", itemName: "SUET", colorName: null, qty: 12.5, warehouseId: null, status: "STOCK" };
const many = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ ...R1, id: `m${i}`, barcode: `M-${i}`, itemName: `KUMAS ${i}` }));
const WARN = /İlk 100 top gösteriliyor/;

describe("RollPickerDialog", () => {
  beforeEach(() => listPickableRolls.mockReset().mockResolvedValue([R1, R2]));

  it("ilk kapsamla tam liste açılır, dışlanan top görünmez; arama süzgeçle birlikte gider; seçilenler verilir", async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    renderWithProviders(<RollPickerDialog open onOpenChange={onOpenChange} title="Top Seç" scopes={SCOPES} excludeIds={["r2"]} onConfirm={onConfirm} />);
    expect(await screen.findByText("PATOS")).toBeTruthy();
    expect(screen.queryByText("POLAR")).toBeNull();
    expect(listPickableRolls).toHaveBeenCalledWith({ "filter[rollScope]": "RAW_STOCK" }, { search: undefined, limit: 101 });
    await userEvent.type(screen.getByPlaceholderText("Barkod / kumaş / renk ara..."), "B-1");
    await waitFor(() => expect(listPickableRolls).toHaveBeenLastCalledWith({ "filter[rollScope]": "RAW_STOCK" }, { search: "B-1", limit: 101 }));
    await userEvent.click(await screen.findByText("PATOS"));
    await userEvent.click(screen.getByRole("button", { name: "Ekle (1)" }));
    expect(onConfirm).toHaveBeenCalledWith([R1]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("seçilenlerin top · metre toplamı; arama değişse de önceki seçim ve toplamı kalır", async () => {
    listPickableRolls.mockImplementation((_f: unknown, o?: { search?: string }) =>
      Promise.resolve(o?.search ? [R3] : [R1, R2]),
    );
    const onConfirm = vi.fn();
    renderWithProviders(<RollPickerDialog open onOpenChange={vi.fn()} title="Top Seç" scopes={SCOPES} onConfirm={onConfirm} />);
    await userEvent.click(await screen.findByText("PATOS"));
    await userEvent.click(screen.getByText("POLAR"));
    expect(flat(screen.getByTestId("list-totals"))).toBe("Seçili:2top·140m");
    await userEvent.type(screen.getByPlaceholderText("Barkod / kumaş / renk ara..."), "SU");
    await userEvent.click(await screen.findByText("SUET"));
    expect(flat(screen.getByTestId("list-totals"))).toBe("Seçili:3top·152,5m");
    await userEvent.click(screen.getByRole("button", { name: "Ekle (3)" }));
    expect(onConfirm).toHaveBeenCalledWith([R1, R2, R3]);
  });

  it("101 satır gelirse ilk 100 gösterilir ve 'aramayı daraltın' uyarısı çıkar", async () => {
    listPickableRolls.mockResolvedValue(many(101));
    renderWithProviders(<RollPickerDialog open onOpenChange={vi.fn()} title="Top Seç" scopes={SCOPES} onConfirm={vi.fn()} />);
    expect(await screen.findByText(WARN)).toBeTruthy();
    expect(screen.getByText("KUMAS 99")).toBeTruthy();
    expect(screen.queryByText("KUMAS 100")).toBeNull();
  });

  it("tam 100 satırda uyarı yok (kesilmemiş)", async () => {
    listPickableRolls.mockResolvedValue(many(100));
    renderWithProviders(<RollPickerDialog open onOpenChange={vi.fn()} title="Top Seç" scopes={SCOPES} onConfirm={vi.fn()} />);
    expect(await screen.findByText("KUMAS 99")).toBeTruthy();
    expect(screen.queryByText(WARN)).toBeNull();
  });
});
