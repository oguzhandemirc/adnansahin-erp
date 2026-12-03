// İş emri yan paneli sadeleştirmesi (panel 1.3.27, 2026-12-03; sipariş paneliyle aynı kalıp). Bekçi iki yönlü:
//  (1) elzem bilgi görünür: no, durum, müşteri, sipariş, parti, kumaş, miktarlar, fasoncu + gün, "İş emrini bitir";
//  (2) aynı bilgi iki kez basılmaz: İE no, En, tip, açık metre bir kez; KPI kutuları / refakat kartı satırı yok;
//      duruma uymayan işlem (Tamamlandı'da fason kabul, paylaştır, renk/en) çizilmez.
// Negatif sonda (kırmızı görüldü): künyeden Müşteri satırı silinince, KPI şeridi (SheetKpis) geri eklenince,
// Fason kabul durum koşulu kaldırılınca ve Termin satırı Tamamlandı'da DeadlineBadge'e dönünce ilgili vaka ❌.
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { WorkOrder } from "./types";

vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({ hasPermission: () => true, hasAnyPermission: () => true }),
}));
vi.mock("@/components/PermissionGate", () => ({ PermissionGate: ({ children }: { children: unknown }) => children }));
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useOpenTarget: () => vi.fn() }));
vi.mock("./detail-v3/PlanningNoteCard", () => ({ PlanningNoteCard: () => null }));
vi.mock("./service", () => ({ workOrderService: { getById: vi.fn(() => new Promise(() => {})) } }));

import { WorkOrderDetailSheet } from "./WorkOrderDetailSheet";
import { sheetMenuItems } from "./WorkOrderSheetActions";

const DAY = 86_400_000;
const sentAt = new Date(Date.now() - 2 * DAY - 3_600_000).toISOString();

const WO = {
  id: "w1",
  workOrderNumber: "IE0212260013",
  type: "ORDER_PRODUCTION",
  status: "IN_PROGRESS",
  width: 320,
  targetQuantity: null,
  targetWeight: null,
  plannedStartDate: null,
  plannedEndDate: "2027-12-02T06:00:00Z",
  routeTemplateId: null,
  routeTemplate: null,
  targetItemId: "i1",
  targetColorId: null,
  targetItem: { id: "i1", code: "K", name: "KRİSTAL BEYAZ-ALTIN" },
  targetColor: null,
  foldType: "4-KAT",
  batches: [{ id: "b1", batchNumber: "P08" }],
  inputRolls: { count: 2, totalMeters: 236 },
  producedRolls: { count: 0, totalMeters: 0, warehouse: { count: 0, totalMeters: 0 }, a1: { count: 0, totalMeters: 0 }, fire: { count: 0, totalMeters: 0 }, items: [] },
  closeSnapshot: null,
  orderLinks: [
    {
      orderLineId: "ol1",
      allocatedQty: 0,
      orderLine: {
        quantity: 200,
        shippedQty: 0,
        unit: "MT",
        width: 320,
        colorId: null,
        order: { id: "o1", orderNumber: "SIP0112260004", status: "CONFIRMED", customer: { id: "c1", code: "M1", name: "SMHTEX TEKSTİL" } },
        item: { id: "i1", name: "KRİSTAL BEYAZ-ALTIN" },
      },
    },
  ],
  steps: [
    {
      id: "s1",
      stepSequence: 1,
      status: "ACTIVE",
      startedAt: "2026-12-02T06:16:51Z",
      station: { id: "st1", code: "BOY", name: "Boyahane (Fason)", type: "EXTERNAL" },
      currentRolls: { count: 2, totalMeters: 236 },
      dispatches: [{ id: "d1", dispatchNo: "FS1", dispatchedAt: sentAt, totalQty: 236, subcontractor: { id: "x", name: "Çisiy" }, rolls: [] }],
    },
    { id: "s2", stepSequence: 2, status: "PENDING", station: { id: "st2", code: "TAM", name: "Tambur", type: "INTERNAL" }, currentRolls: { count: 0, totalMeters: 0 } },
  ],
  createdAt: "2026-12-02T06:00:00Z",
  updatedAt: "2026-12-02T06:00:00Z",
} as unknown as WorkOrder;

const render = (wo: WorkOrder = WO) =>
  renderWithProviders(<WorkOrderDetailSheet workOrder={wo} open onOpenChange={() => {}} onEdit={() => {}} />);

/** Görünür metin (ekran okuyucu başlığı `.sr-only` sayılmaz). */
const visible = (re: RegExp | string) => screen.queryAllByText(re).filter((el) => !el.closest(".sr-only"));

describe("WorkOrderDetailSheet — elzem bilgi görünür", () => {
  it("no, durum, müşteri, sipariş, parti, kumaş ve miktarlar", async () => {
    render();
    expect(await screen.findByTestId("wo-kunye")).toBeInTheDocument();
    expect(visible("IE0212260013")).toHaveLength(1);
    expect(screen.getByText("Devam Ediyor")).toBeInTheDocument();
    expect(screen.getByTestId("kunye-musteri").textContent).toContain("SMHTEX TEKSTİL");
    expect(screen.getByTestId("kunye-siparis-no").textContent).toContain("SIP0112260004");
    expect(screen.getByTestId("kunye-parti").textContent).toContain("P08");
    expect(screen.getByTestId("kunye-kumas").textContent).toContain("KRİSTAL BEYAZ-ALTIN");
    expect(screen.getByTestId("kunye-siparis").textContent).toContain("200 m");
    expect(screen.getByTestId("kunye-giren").textContent).toContain("2 top · 236 m");
    expect(screen.getByTestId("kunye-sevk").textContent).toContain("0 m");
    expect(screen.getByTestId("kunye-acik").textContent).toContain("200 m");
  });

  it("fasonda: fasoncu adı ve gün; başlama tarihi adımdan", async () => {
    render();
    const f = await screen.findByTestId("kunye-fason");
    expect(f.textContent).toContain("Çisiy");
    expect(f.textContent).toContain("2 gündür");
    expect(screen.getByTestId("kunye-baslama").textContent).toContain("02.12.2026");
  });

  it("altta tek 'İş emrini bitir'; eski Kapat / İptal Et yok", async () => {
    render();
    expect(await screen.findAllByRole("button", { name: /İş emrini bitir/ })).toHaveLength(1);
    // Tek "Kapat" panelin kendi X düğmesidir (ekran okuyucu adı); eski "Kapat" eylemi yok.
    expect(screen.queryAllByRole("button", { name: /^Kapat$/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /İptal Et/i })).toBeNull();
  });
});

describe("WorkOrderDetailSheet — tekrar yok", () => {
  it("En, tip ve açık metre bir kez; KPI kutusu ve refakat kartı satırı yok", async () => {
    render();
    await screen.findByTestId("wo-kunye");
    expect(visible(/320 cm/)).toHaveLength(1);
    expect(visible(/Siparişe Özel/)).toHaveLength(1);
    expect(visible(/^200 m$/)).toHaveLength(2); // Sipariş (istenen) + Açık — iki ayrı bilgi
    expect(screen.queryByText(/Açık Sipariş/i)).toBeNull();
    expect(screen.queryByText(/Üretime Giren/)).toBeNull(); // KPI başlığı (büyük harfli) yok; künye "Üretime giren"
    expect(screen.queryByText(/Refakat/)).toBeNull();
  });

  it("Diğer işlemler menüsü üretimde fason kabul içerir", async () => {
    render();
    await userEvent.click(await screen.findByRole("button", { name: /Diğer işlemler/ }));
    expect(await screen.findByRole("menuitem", { name: /Fason kabul/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Hareketler/ })).toBeInTheDocument();
  });
});

// 2026-12-04 negatif sonda (kırmızı görüldü): Paylaştır satırına eski `open &&` şartı geri konunca Tamamlandı vakası ❌.
describe("sheetMenuItems — duruma uymayan işlem çizilmez", () => {
  const perms = { has: () => true, hasAny: () => true };
  it("Tamamlandı: fason kabul, renk/en, parti ekle yok; Paylaştır + Sipariş bağla VAR (tam sayfa başlıkla aynı)", () => {
    const items = sheetMenuItems({ ...WO, status: "COMPLETED" } as WorkOrder, false, perms);
    for (const k of ["fason", "color", "width", "batch", "edit"]) expect(items).not.toContain(k);
    expect(WO.orderLinks?.length ?? 0).toBeGreaterThan(0);
    expect(items).toContain("allocate");
    expect(items).toContain("link");
    expect(items).toContain("events");
  });
  it.each(["CANCELLED", "SUPERSEDED"])("%s: Sipariş bağla, Fason kabul, Paylaştır yok", (status) => {
    const items = sheetMenuItems({ ...WO, status } as WorkOrder, false, perms);
    for (const k of ["link", "fason", "allocate"]) expect(items).not.toContain(k);
  });
  it("Üretimde: fason adımı varsa fason kabul var, yoksa yok", () => {
    expect(sheetMenuItems(WO, true, perms)).toContain("fason");
    const noFason = { ...WO, steps: [WO.steps[1]] } as WorkOrder;
    expect(sheetMenuItems(noFason, true, perms)).not.toContain("fason");
  });
});
