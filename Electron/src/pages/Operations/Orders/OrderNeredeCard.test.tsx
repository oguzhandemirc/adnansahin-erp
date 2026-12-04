import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { OrderNeredeDetail } from "./types";

const getNerede = vi.fn();
vi.mock("./service", () => ({
  orderService: { getNerede: (...a: unknown[]) => getNerede(...a) },
}));

import { OrderNeredeCard, readySacksHint } from "./OrderNeredeCard";

// Eski kart şekli (`workOrders`) sunucudan gelmeye devam eder; yeni kart onu OKUMAZ.
const LEGACY_WO: OrderNeredeDetail["workOrders"][number] = {
  id: "w1",
  workOrderNumber: "IE-0042",
  status: "IN_PROGRESS",
  itemName: "Saten",
  colorName: "1234 Ekru",
  targetQuantity: 2400,
  unit: "MT",
  steps: [{ id: "s1", sequence: 1, name: "Ham kontrol", isExternal: false, state: "DONE", rollCount: 0, qty: 0, fason: [], text: "Ham kontrol" }],
  ready: { rollCount: 6, qty: 1800, text: "Sevke hazır · 6 top · 1.800 m" },
  lastMovementAt: "2026-11-04T11:32:00.000Z",
  lastMovementText: "04.11.2026 14:32",
};

const BASE: Omit<OrderNeredeDetail, "progress"> = {
  orderId: "o1",
  nerede: { kind: "FASON", tone: "orange", text: "Fasonda – Özbek Boya · 12 top · 3 gündür · +1 yerde daha", extraPlaces: 1, overdue: true, overdueText: "Termini geçti" },
  sevk: { kind: "NONE", text: "Henüz gönderilmedi", shipped: 0, requested: 2400, unit: "MT" },
  workOrders: [LEGACY_WO],
};

const RUNNING: OrderNeredeDetail = {
  ...BASE,
  progress: {
    kind: "RUNNING",
    text: null,
    workOrders: [
      {
        id: "w1",
        workOrderNumber: "IE-0042",
        itemName: "Saten",
        colorName: "1234 Ekru",
        lines: [
          { kind: "FASON", text: "Fasonda – Özbek Boya · 12 top · 3 gündür", rollCount: 12, openCount: 0, days: 3 },
          { kind: "STEP", text: "Kurşun + KK2: 4 top · 12 dökme", rollCount: 16, openCount: 12, days: null },
        ],
        lastMovementText: "04.11.2026 14:32",
      },
      {
        id: "w2",
        workOrderNumber: "IE-0043",
        itemName: null,
        colorName: null,
        lines: [{ kind: "NOT_STARTED", text: "İşe başlanmadı", rollCount: 0, openCount: 0, days: null }],
        lastMovementText: null,
      },
    ],
  },
};

const DONE: OrderNeredeDetail = {
  ...BASE,
  nerede: { kind: "READY", tone: "green", text: "Sevke hazır · 33 top", extraPlaces: 0, overdue: false, overdueText: null },
  sevk: { kind: "PARTIAL", text: "Bir kısmı gönderildi (305 / 400 m)", shipped: 305, requested: 400, unit: "MT" },
  progress: { kind: "DONE", text: "Üretim bitti", workOrders: [] },
};

describe("OrderNeredeCard — yan panel (yalnız bitmemiş iş)", () => {
  // Gövde bloklu: beforeEach'in dönüş değeri vitest'te temizlik fonksiyonudur (mockReset mock'u döndürür).
  beforeEach(() => {
    getNerede.mockReset();
  });

  it("işi süren İE: fason + aşama cümleleri sunucudan, son hareket, termin rozeti, müşteri sevki", async () => {
    getNerede.mockResolvedValue({ success: true, data: RUNNING });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    expect(await screen.findByTestId("order-nerede-card")).toBeInTheDocument();
    expect(getNerede).toHaveBeenCalledTimes(1); // sipariş başına TEK istek
    expect(screen.getAllByTestId("nerede-wo")).toHaveLength(2);
    expect(screen.getByText("Fasonda – Özbek Boya · 12 top · 3 gündür")).toBeInTheDocument();
    expect(screen.getByText("Kurşun + KK2: 4 top · 12 dökme")).toBeInTheDocument();
    expect(screen.getByText("İşe başlanmadı")).toBeInTheDocument();
    expect(screen.getByText("Son hareket: 04.11.2026 14:32")).toBeInTheDocument();
    // Son hareket yalnız işi süren İE'de; başlanmamış İE'de satır yok.
    expect(screen.getAllByText(/^Son hareket:/)).toHaveLength(1);
    expect(screen.getByText("Saten · 1234 Ekru")).toBeInTheDocument();
    expect(screen.getByTestId("nerede-overdue")).toHaveTextContent("Termini geçti");
    expect(screen.getByText("Müşteriye: henüz gönderilmedi")).toBeInTheDocument();
    // Kaldırılanlar: adım çizgisi ve liste rozeti tekrarı; hazır topu olmayan siparişte "Sevke hazır" satırı yok.
    expect(screen.queryByTestId("nerede-trail")).toBeNull();
    expect(screen.queryByText(/Sevke hazır/)).toBeNull();
    expect(screen.queryByText(/\+1 yerde daha/)).toBeNull();
  });

  it("bitmemiş iş yoksa: 'Üretim bitti' + müşteri sevki; depodaki hazır top gösterilmez", async () => {
    getNerede.mockResolvedValue({ success: true, data: DONE });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="PARTIAL_SHIPPED" open />);
    expect(await screen.findByTestId("nerede-progress-text")).toHaveTextContent("Üretim bitti");
    expect(screen.queryByTestId("nerede-wo")).toBeNull();
    expect(screen.queryByText(/Sevke hazır/)).toBeNull();
    expect(screen.getByText(/305 \/ 400 m/)).toBeInTheDocument();
  });

  it("sevke hazır satırı: listedeki sayının karşılığı + depoda/çuvalda kırılımı, toplam eşit, çuvallar ⓘ'de", async () => {
    const ready: NonNullable<OrderNeredeDetail["ready"]> = {
      rollCount: 6,
      openCount: 0,
      qty: 1840,
      text: "Sevke hazır: 6 top · 1.840 m",
      parts: [
        { kind: "WAREHOUSE", rollCount: 4, text: "4 depoda" },
        { kind: "SACK", rollCount: 1, text: "1 çuvalda" },
        { kind: "OTHER_SACK", rollCount: 1, text: "1 başka müşterinin çuvalında" },
      ],
      sacks: [
        { sackNo: "CV0312260018", rollCount: 1, otherCustomer: false },
        { sackNo: "CV0312260020", rollCount: 1, otherCustomer: true },
      ],
    };
    getNerede.mockResolvedValue({ success: true, data: { ...DONE, nerede: { ...DONE.nerede, text: "Sevke hazır · 6 top" }, ready } });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open showSevk={false} />);
    const row = await screen.findByTestId("nerede-ready");
    expect(row).toHaveTextContent("Sevke hazır: 6 top · 1.840 m");
    expect(screen.getByTestId("nerede-ready-parts")).toHaveTextContent("4 depoda · 1 çuvalda · 1 başka müşterinin çuvalında");
    // Kırılım toplamı = listedeki "Sevke hazır · 6 top".
    const sum = ready.parts.reduce((a, p) => a + Number(/^(\d+)/.exec(p.text)?.[1]), 0);
    expect(sum).toBe(6);
    expect(screen.getByRole("button", { name: "Çuvallar: CV0312260018 (1 top), CV0312260020 (1 top, başka müşteri)" })).toBeInTheDocument();
    // Üst cümle ve kart düzeni korunur; liste rozeti tekrarı yok.
    expect(screen.getByTestId("nerede-progress-text")).toHaveTextContent("Üretim bitti");
    expect(screen.queryByText("Sevke hazır · 6 top")).toBeNull();
  });

  it("yalnız depoda hazır: çuval ⓘ yok", async () => {
    const ready = { rollCount: 2, openCount: 0, qty: 200, text: "Sevke hazır: 2 top · 200 m", parts: [{ kind: "WAREHOUSE" as const, rollCount: 2, text: "2 depoda" }], sacks: [] };
    getNerede.mockResolvedValue({ success: true, data: { ...DONE, ready } });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    expect(await screen.findByTestId("nerede-ready-parts")).toHaveTextContent("2 depoda");
    expect(screen.queryByRole("button", { name: /Çuvallar/ })).toBeNull();
  });

  it("ready null ya da eski sunucu (alan yok): sevke hazır satırı çizilmez", async () => {
    getNerede.mockResolvedValue({ success: true, data: { ...RUNNING, ready: null } });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    expect(await screen.findByTestId("order-nerede-card")).toBeInTheDocument();
    expect(screen.queryByTestId("nerede-ready")).toBeNull();
  });

  it("çuval ipucu 8 çuvaldan sonra kısalır", () => {
    const sacks = Array.from({ length: 10 }, (_, i) => ({ sackNo: `CV${i}`, rollCount: 1, otherCustomer: false }));
    expect(readySacksHint(sacks)).toMatch(/CV7 \(1 top\) · \+2 çuval$/);
    expect(readySacksHint([])).toBe("");
  });

  it("eski sunucu (progress yok): yalnız 'Nerede?' rozeti + sevk satırı, İE kartı yok", async () => {
    getNerede.mockResolvedValue({ success: true, data: BASE });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    expect(await screen.findByText("Fasonda – Özbek Boya · 12 top · 3 gündür · +1 yerde daha")).toBeInTheDocument();
    expect(screen.queryByTestId("nerede-wo")).toBeNull();
    expect(screen.getByText("Müşteriye: henüz gönderilmedi")).toBeInTheDocument();
  });

  it("iptal siparişte sunucunun 'Henüz gönderilmedi' cümlesi yerine 'Sipariş iptal edildi' yazar", async () => {
    getNerede.mockResolvedValue({ success: true, data: { ...RUNNING, progress: { kind: "CLOSED", text: "Sipariş iptal edildi", workOrders: [] } } });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="CANCELLED" open />);
    expect((await screen.findAllByText("Sipariş iptal edildi")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Henüz gönderilmedi")).toBeNull();
  });

  it("showSevk varsayılan (true): 'Müşteriye: …' satırı var", async () => {
    getNerede.mockResolvedValue({ success: true, data: RUNNING });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    expect(await screen.findByTestId("nerede-sevk")).toHaveTextContent("Müşteriye: henüz gönderilmedi");
  });

  it("showSevk=false: 'Müşteriye: …' satırı yok, iş cümleleri durur", async () => {
    getNerede.mockResolvedValue({ success: true, data: DONE });
    renderWithProviders(<OrderNeredeCard orderId="o1" status="PARTIAL_SHIPPED" open showSevk={false} />);
    expect(await screen.findByTestId("nerede-progress-text")).toHaveTextContent("Üretim bitti");
    expect(screen.queryByTestId("nerede-sevk")).toBeNull();
    expect(screen.queryByText(/Müşteriye/)).toBeNull();
    expect(screen.queryByText(/305 \/ 400 m/)).toBeNull();
  });

  it("kapalı panelde istek atılmaz", () => {
    renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open={false} />);
    expect(getNerede).not.toHaveBeenCalled();
  });

  it("veri yoksa (eski sunucu / hata yakalandı) kart çizilmez", async () => {
    getNerede.mockResolvedValue(null);
    const { container } = renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    await waitFor(() => expect(getNerede.mock.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("sunucu hata dönerse kart çizilmez (sayfa kırılmaz)", async () => {
    getNerede.mockRejectedValue(new Error("Sunucu hatası"));
    const { container } = renderWithProviders(<OrderNeredeCard orderId="o1" status="APPROVED" open />);
    await waitFor(() => expect(getNerede.mock.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });
});
