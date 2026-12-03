import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { OutputRollsParams, OutputRollsResult } from "./output-rolls";

const getOutputRolls = vi.fn();
vi.mock("../service", () => ({ workOrderService: { getOutputRolls: (...a: unknown[]) => getOutputRolls(...a) } }));
vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: () => true }) }));
vi.mock("@/pages/Operations/Rolls/service", () => ({ rollService: { getById: vi.fn(() => new Promise(() => {})) } }));
vi.mock("@/pages/Operations/Rolls/RollDetailSheet", () => ({ RollDetailSheet: () => null }));

import { OutputRollsSection } from "./OutputRollsSection";

const now = (label: string, details: string[] = [label], more = 0) => ({ key: "DEPODA" as const, label, more, details });

function result(over: Partial<OutputRollsResult> = {}): OutputRollsResult {
  return {
    items: [
      {
        id: "r1", barcode: "T001", batchId: "b1", batchNumber: "P-1", exitAt: "2026-12-01T08:00:00Z",
        exitQtyM: 100, exitQualityLabel: "1.K", exitQualityKey: "FIRST",
        now: { key: "KESILDI", label: "Kesildi → 2 top (T002, T003)", more: 0, details: ["Kesildi → 2 top (T002, T003)"] },
        cutChildren: [
          { id: "c1", barcode: "T002", qtyM: 50, now: now("Çuvalda · CV1 · Müşteri A"), children: [] },
          {
            id: "c2", barcode: "T003", qtyM: 52,
            now: { key: "KESILDI", label: "Kesildi → 1 top (T004)", more: 0, details: ["Kesildi → 1 top (T004)"] },
            children: [{ id: "g1", barcode: "T004", qtyM: 52, now: now("Sevk edildi · SVK9"), children: [] }],
          },
        ],
      },
      {
        id: "r2", barcode: "T010", batchId: "b2", batchNumber: "P-2", exitAt: "2026-12-01T09:00:00Z",
        exitQtyM: 120, exitQualityLabel: "1.K", exitQualityKey: "FIRST",
        now: now("Kalite: 1.K → A1", ["Depoda", "Kalite: 1.K → A1", "Metre: 110 m (çıkışta 120 m)"], 1),
      },
    ],
    nextCursor: null,
    total: 2,
    summary: { count: 2, exitMeters: 220, byBatch: [
      { batchId: "b1", batchNumber: "P-1", count: 1, exitMeters: 100 },
      { batchId: "b2", batchNumber: "P-2", count: 1, exitMeters: 120 },
    ] },
    options: {
      batches: [{ id: "b1", batchNumber: "P-1", count: 1 }, { id: "b2", batchNumber: "P-2", count: 1 }],
      quality: [{ key: "FIRST", count: 2 }, { key: "SECOND", count: 1 }, { key: "SCRAP", count: 0 }, { key: "OTHER", count: 0 }],
      now: [{ key: "DEPODA", count: 1 }, { key: "KESILDI", count: 1 }],
    },
    applied: { quality: ["FIRST"], defaultQuality: ["FIRST"], includeSecond: false },
    ...over,
  };
}

const lastParams = (): OutputRollsParams => getOutputRolls.mock.calls.at(-1)?.[1] as OutputRollsParams;

describe("OutputRollsSection — Çıkan Toplar", () => {
  beforeEach(() => {
    getOutputRolls.mockReset();
    getOutputRolls.mockResolvedValue({ success: true, data: result() });
  });

  it("özet şeridi sunucudan: toplam + varsayılan kapsam + parti alt toplamları", async () => {
    renderWithProviders(<OutputRollsSection workOrderId="wo1" />);
    const strip = await screen.findByTestId("output-rolls-summary");
    expect(strip.textContent).toContain("2 top · 220 m");
    expect(strip.textContent).toContain("1. kalite");
    expect(strip.textContent).toContain("P-1: 1 top · 100 m");
    // İlk istekte kalite parametresi YOK → sunucunun varsayılanı (ayar) geçerli.
    expect(lastParams().quality).toBeUndefined();
  });

  it("değişen satırda işaret ve '+N değişiklik'", async () => {
    renderWithProviders(<OutputRollsSection workOrderId="wo1" />);
    expect(await screen.findByText("Kalite: 1.K → A1")).toBeTruthy();
    expect(screen.getByText("+1 değişiklik")).toBeTruthy();
    expect(screen.getAllByLabelText("Çıkıştan bu yana değişti")).toHaveLength(1);
  });

  it("kesilen top alt satırları çok seviyeli açılır, her birinin kendi 'şu an'ı", async () => {
    const user = userEvent.setup();
    renderWithProviders(<OutputRollsSection workOrderId="wo1" />);
    await screen.findByText("T001");
    expect(screen.queryAllByTestId("output-roll-subrow")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Kesilen topları göster" }));
    expect(screen.getAllByTestId("output-roll-subrow")).toHaveLength(3);
    expect(screen.getByText("Çuvalda · CV1 · Müşteri A")).toBeTruthy();
    expect(screen.getByText("Sevk edildi · SVK9")).toBeTruthy();
    // Alt satırlar ana satır sayısına eklenmez.
    expect(screen.getAllByTestId("output-roll-row")).toHaveLength(2);
  });

  it("süzme ve sıralama sunucuya parametre olarak gider", async () => {
    const user = userEvent.setup();
    renderWithProviders(<OutputRollsSection workOrderId="wo1" />);
    await screen.findByText("T001");
    await user.click(screen.getByRole("button", { name: /^2\. kalite/ }));
    await waitFor(() => expect(lastParams().quality).toEqual(["FIRST", "SECOND"]));
    await user.click(screen.getByRole("button", { name: /^P-2 1$/ }));
    await waitFor(() => expect(lastParams().batchIds).toEqual(["b2"]));
    await user.click(screen.getByRole("button", { name: "Çıkış m" }));
    await waitFor(() => expect(lastParams()).toMatchObject({ sortBy: "exitQty", sortOrder: "desc" }));
  });

  it("eski sunucu (uç yok, 404) → bölüm hiç çizilmez", async () => {
    getOutputRolls.mockRejectedValue({ response: { status: 404 } });
    renderWithProviders(<OutputRollsSection workOrderId="wo1" />);
    await waitFor(() => expect(getOutputRolls).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Çıkan Toplar")).toBeNull());
  });
});
