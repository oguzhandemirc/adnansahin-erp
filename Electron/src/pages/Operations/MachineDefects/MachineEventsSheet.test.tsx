// =============================================================================
// Makine Hataları yan paneli — "Daha fazla" imleç akışı · görünüm çipi → istek · barkod → top detayı · izinsiz düz metin
// =============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import { MachineEventsSheet } from "./MachineEventsSheet";
import type { MachineDefectFilters, MachineEvent } from "./machineDefects";

const getReport = vi.fn();
const getRoll = vi.fn();
let perms: string[] = ["report:quality", "roll:read"];
vi.mock("@/pages/Reports/_services/reportsClient", () => ({ reportsClient: { get: (...a: unknown[]) => getReport(...a) } }));
vi.mock("@/hooks/useRoleAccess", () => ({ useRoleAccess: () => ({ hasPermission: (p: string) => perms.includes(p) }) }));
vi.mock("@/pages/Operations/Rolls/service", () => ({ rollService: { getById: (...a: unknown[]) => getRoll(...a) } }));
vi.mock("@/pages/Operations/Rolls/RollDetailSheet", () => ({
  RollDetailSheet: (p: { open: boolean; roll: { barcode: string } | null }) => (p.open ? <div>Top detayı {p.roll?.barcode}</div> : null),
}));

const ROW: SourceMachineRow = {
  kind: "MACHINE", machineId: "m1", machineCode: "T1", ad: "Tezgâh 1", aktif: true,
  hamTop: 12, girisMetre: 1200, hataliTop: 1, hataAdedi: 2, hataOrani: 8.3, hataTipleri: [{ defectTypeId: "d", ad: "Delik", adet: 2 }],
  kk1SorunluTop: 3, kk1SorunAdedi: 4, kk1SorunOrani: 25, kk1SorunKirilimi: [{ defectTypeId: "l", ad: "Leke", adet: 4 }],
};
const NONE: MachineDefectFilters = { machineIds: [], defectTypeId: null, onlyProblem: false, q: "" };
const ev = (i: number): MachineEvent => ({
  tur: i % 2 ? "HATA" : "KK1", id: `e${i}`, at: "2026-11-20T08:00:00.000Z", rollId: `r${i}`, barkod: `B-${i}`,
  metre: 100, sorunlar: i % 2 ? ["Delik"] : [], istasyon: "KK1", kullanici: "Ali",
});
const ok = (data: unknown) => Promise.resolve({ success: true, data, range: {} });

function renderSheet(filters = NONE) {
  return renderWithProviders(
    <MachineEventsSheet row={ROW} open range={{ dateFrom: "F", dateTo: "T" }} periodLabel="01.11.2026 – 29.11.2026" filters={filters} onClose={() => {}} />,
  );
}

beforeEach(() => {
  getReport.mockReset();
  getRoll.mockReset();
  perms = ["report:quality", "roll:read"];
  getReport.mockImplementation((_path: string, p: Record<string, string | undefined>) =>
    ok(p.cursor === "c2" ? { items: [ev(3)], nextCursor: null } : { items: [ev(1), ev(2)], nextCursor: "c2" }));
});

describe("MachineEventsSheet", () => {
  it("ilk sayfa → 'Daha fazla' imleçle ikinci sayfayı ekler; son sayfada düğme kalkar", async () => {
    renderSheet();
    expect(await screen.findByText("B-1")).toBeTruthy();
    expect(getReport).toHaveBeenCalledWith("quality/source-machine/m1/events", expect.objectContaining({ dateFrom: "F", dateTo: "T", cursor: undefined }));
    expect(screen.getByText("Delik", { selector: "span" })).toBeTruthy(); // en sık sorun çipi
    await userEvent.click(screen.getByRole("button", { name: "Daha fazla" }));
    expect(await screen.findByText("B-3")).toBeTruthy();
    expect(getReport).toHaveBeenLastCalledWith("quality/source-machine/m1/events", expect.objectContaining({ cursor: "c2" }));
    expect(screen.queryByRole("button", { name: "Daha fazla" })).toBeNull();
    expect(screen.getByText(/3 hareket gösteriliyor · hepsi bu/)).toBeTruthy();
  });

  it("görünüm çipi isteği değiştirir; ana süzgeçte 'yalnız sorunlu' açıksa panel sorunlularla açılır", async () => {
    renderSheet({ ...NONE, onlyProblem: true });
    await screen.findByText("B-1");
    expect(getReport).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ sorunlu: "true", tur: undefined }));
    await userEvent.click(screen.getByRole("button", { name: "Sonradan hata" }));
    await waitFor(() => expect(getReport).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ tur: "hata", sorunlu: undefined })));
  });

  it("barkod tıklanınca top detayı açılır; roll:read yoksa barkod düz metindir", async () => {
    getRoll.mockResolvedValue({ success: true, data: { id: "r1", barcode: "B-1" } });
    const view = renderSheet();
    await userEvent.click(await screen.findByRole("button", { name: "B-1" }));
    expect(await screen.findByText("Top detayı B-1")).toBeTruthy();
    expect(getRoll).toHaveBeenCalledWith("r1");
    view.unmount();
    perms = ["report:quality"];
    renderSheet();
    expect(await screen.findByText("B-1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "B-1" })).toBeNull();
  });

  it("hareketsiz satırda istek atılmaz, düz cümle gösterilir", async () => {
    renderWithProviders(
      <MachineEventsSheet row={{ ...ROW, hamTop: 0, hataAdedi: 0, hataliTop: 0 }} open range={{}} periodLabel="—" filters={NONE} onClose={() => {}} />,
    );
    expect(await screen.findByText(/giren top ya da ona bağlanan hata yok/)).toBeTruthy();
    expect(getReport).not.toHaveBeenCalled();
  });
});
