import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { OrderNeredeDetail } from "./types";

const getNerede = vi.fn();
vi.mock("./service", () => ({
  orderService: { getNerede: (...a: unknown[]) => getNerede(...a) },
}));

import { OrderNeredeCard } from "./OrderNeredeCard";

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
    // Kaldırılanlar: adım çizgisi, "Sevke hazır" satırı ve liste rozeti tekrarı.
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
