import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";

// ═══════════════════════════════════════════════════════════════════════════
// BEKÇİ — sevkiyat kur modalında SİPARİŞ ARAMA (2026-09-04 saha isteği)
//
//   §1  Terim SUNUCUYA gider (`search` parametresi) — istemcide süzülmez.
//       ⚠️ Bu bekçinin asıl işi bu: uç `take: 300` ile keser, kesilmiş diziyi
//       istemcide süzmek "sonuç yok" YALANI üretir (2026-08-12 dersi).
//   §2  Sunucu boş dönerse mesaj "bu müşterinin siparişi yok" DEMEZ — arama
//       terimini söyler (olmayan bir gerçeği bildirmek yasak).
//   §3  Görünmeyen SEÇİLİ sipariş sessizce kaybolmaz; sipariş no + × çipi ile
//       gösterilir ve × ile kaldırılabilir (inceleme 2026-12-03).
//   §4  Müşteri değişince arama SIFIRLANIR (eski terim yeni cariyi boş gösterir).
// ═══════════════════════════════════════════════════════════════════════════

const listOpenOrders = vi.fn();
vi.mock("./service", () => ({
  sackHubService: { listOpenOrders: (...a: unknown[]) => listOpenOrders(...a) },
}));

import { ShipmentOrderSelect } from "./ShipmentOrderSelect";

const line = (id: string, name: string, openQty = 100) => ({
  lineId: id, item: { id: `i-${name}`, code: "P", name }, color: null, width: null, customerItemName: null, customerColorName: null,
  requested: openQty, shipped: 0, openQty, warehouseAvailable: 0, covered: false,
});
const order = (
  id: string,
  no: string,
  extra: { orderDate?: string | null; deadline?: string | null; lines?: ReturnType<typeof line>[] } = {},
) => ({
  order: { id, orderNumber: no, status: "OPEN", deadline: extra.deadline ?? null, ...("orderDate" in extra ? { orderDate: extra.orderDate } : {}), customer: { id: "c1", name: "ACME" }, branch: null },
  lines: extra.lines ?? [line(`${id}-l1`, "PATOS")],
});

/** Gövde satırlarındaki sipariş no'ları, ekrandaki sırayla. */
const shownOrderNos = (): string[] =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((r) => r.querySelector("[data-order-no]")?.textContent ?? "")
    .filter(Boolean);

// ⚠️ GÖVDE PARANTEZLİ: `() => listOpenOrders.mockReset()` yazımı mock'un
// KENDİSİNİ döndürür ve vitest, beforeEach'ten dönen fonksiyonu bir CLEANUP
// kancası sayıp test sonunda ARGÜMANSIZ çağırır — sahte bir `listOpenOrders()`
// çağrısı doğar ve çağrı sayısına/argümanlarına bakan sondalar bozulur.
beforeEach(() => {
  listOpenOrders.mockReset();
});

describe("ShipmentOrderSelect — sipariş arama", () => {
  it("§1 arama terimi SUNUCUYA gider (istemci süzmesi değil)", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data: [order("o1", "SIP-001"), order("o2", "SIP-002")] });
    renderWithProviders(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />,
    );
    await screen.findByText("SIP-001");

    // İlk çağrı süzgeçsiz.
    expect(listOpenOrders).toHaveBeenCalledWith({ customerId: "c1", branchId: undefined, search: undefined });

    await userEvent.type(screen.getByPlaceholderText(/Sipariş no/i), "SIP-002");

    // ⚠️ SUNUCU çağrısı terimi TAŞIMALI. İstemci süzmesine dönülürse bu bekleyiş
    // zaman aşımına düşer — negatif sondanın tuttuğu yer burası.
    await waitFor(() =>
      expect(listOpenOrders).toHaveBeenCalledWith({ customerId: "c1", branchId: undefined, search: "SIP-002" }),
    );
  });

  it("§2 sunucu boş dönünce 'siparişi yok' DEMEZ, terimi söyler", async () => {
    listOpenOrders.mockImplementation((p: { search?: string }) =>
      Promise.resolve({ success: true, data: p.search ? [] : [order("o1", "SIP-001")] }),
    );
    renderWithProviders(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />,
    );
    await screen.findByText("SIP-001");
    await userEvent.type(screen.getByPlaceholderText(/Sipariş no/i), "yok");

    const msg = await screen.findByText(/eşleşen açık sipariş yok/i);
    expect(msg.textContent).toContain("yok");
    // Olmayan gerçeği bildirme yasağı: cari GERÇEKTEN siparişsiz değil.
    expect(screen.queryByText(/Bu müşterinin açık siparişi yok/i)).toBeNull();
  });

  it("§3 listede görünmeyen SEÇİLİ sipariş kaldırılabilir çip olarak çıkar; × kaldırır", async () => {
    // Sunucu yalnız o2'yi döndürüyor; o1 seçili ama listede YOK (ör. şubesiz İE siparişi).
    listOpenOrders.mockResolvedValue({ success: true, data: [order("o2", "SIP-002")] });
    const onToggle = vi.fn();
    renderWithProviders(
      <ShipmentOrderSelect
        customerId="c1"
        branchId="s1"
        selectedIds={new Set(["o1", "o2"])}
        onToggle={onToggle}
        producedFor={[{ orderId: "o1", orderNumber: "SIP-WO", status: "OPEN", customerId: "c1", customerName: "ACME", branchId: null, meters: 10, rollCount: 1, specs: [] }]}
      />,
    );
    await screen.findByText("SIP-002");
    const chips = document.querySelectorAll("[data-hidden-selected]");
    // Görünen seçili (o2) çip olmaz; yalnız görünmeyen o1, sipariş no'suyla.
    expect(chips).toHaveLength(1);
    expect(chips[0]!.textContent).toContain("SIP-WO");
    await userEvent.click(screen.getByRole("button", { name: "SIP-WO seçimini kaldır" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith("o1");
  });

  it("§3b her seçim görünürse çip yok (negatif sonda)", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data: [order("o2", "SIP-002")] });
    renderWithProviders(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set(["o2"])} onToggle={vi.fn()} />,
    );
    await screen.findByText("SIP-002");
    expect(document.querySelectorAll("[data-hidden-selected]")).toHaveLength(0);
    expect(screen.queryByText(/Listede görünmeyen seçim/)).toBeNull();
  });

  it("§4 müşteri değişince arama sıfırlanır", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data: [order("o1", "SIP-001")] });
    const { rerender } = renderWithProviders(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />,
    );
    await screen.findByText("SIP-001");
    const box = screen.getByPlaceholderText(/Sipariş no/i) as HTMLInputElement;
    await userEvent.type(box, "abc");
    expect(box.value).toBe("abc");

    rerender(<ShipmentOrderSelect customerId="c2" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />);
    await waitFor(() => expect((screen.getByPlaceholderText(/Sipariş no/i) as HTMLInputElement).value).toBe(""));
    // Yeni cari süzgeçsiz sorulur — eski terim taşınmaz.
    await waitFor(() =>
      expect(listOpenOrders).toHaveBeenCalledWith({ customerId: "c2", branchId: undefined, search: undefined }),
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// BEKÇİ — sipariş TABLOSU (2026-12-03 kullanıcı isteği)
//   §5  Her sipariş TEK satır — çok kalemli sipariş ilk kalem + "+n" ile.
//   §6  Varsayılan sıra oluşturma tarihi eski → yeni (FIFO), sunucu sırası
//       ne olursa olsun; tarihsiz satır sonda.
//   §7  Sütun başlığına tık sırayı çevirir (aria-sort ile).
//   §8  Oluşturma tarihi yoksa (eski backend) hücre "—".
//   §9  "Termini geçmiş" süzgeci yalnız geçmiş terminli satırı bırakır; gizlenen
//       SEÇİLİ sipariş şeritle söylenir.
//   §10 Satıra tık seçimi değiştirir; kutuya tık ÇİFT tetiklemez.
// ═══════════════════════════════════════════════════════════════════════════
describe("ShipmentOrderSelect — sipariş tablosu", () => {
  const data = [
    // Sunucu sırası (deadline asc) bilerek FIFO'dan farklı.
    order("o2", "SIP-002", { orderDate: "2026-11-20T09:00:00.000Z", deadline: "2020-01-01T00:00:00.000Z" }),
    order("o3", "SIP-003", { orderDate: null }),
    order("o1", "SIP-001", {
      orderDate: "2026-10-05T09:00:00.000Z",
      lines: [line("a", "PATOS"), line("b", "SUPREM"), line("c", "RIBANA")],
    }),
  ];

  it("§5 her sipariş tek satır; çok kalemli satır ilk kalem + '+2'", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />);
    await screen.findByText("SIP-001");
    expect(screen.getAllByRole("row")).toHaveLength(1 + 3);
    const row = screen.getByText("SIP-001").closest("tr")!;
    expect(row.textContent).toContain("PATOS");
    expect(row.textContent).toContain("+2");
    expect(row.textContent).not.toContain("SUPREM");
  });

  it("§6 varsayılan FIFO: oluşturma tarihi eski → yeni, tarihsiz sonda", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />);
    await screen.findByText("SIP-001");
    expect(shownOrderNos()).toEqual(["SIP-001", "SIP-002", "SIP-003"]);
  });

  it("§7 başlığa tık sırayı çevirir", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />);
    await screen.findByText("SIP-001");
    const header = screen.getByRole("button", { name: /Oluşturma/ });
    expect(header.closest("th")!.getAttribute("aria-sort")).toBe("ascending");
    await userEvent.click(header);
    expect(header.closest("th")!.getAttribute("aria-sort")).toBe("descending");
    // Azalanda da tarihsiz satır sonda kalır.
    expect(shownOrderNos()).toEqual(["SIP-002", "SIP-001", "SIP-003"]);

    await userEvent.click(screen.getByRole("button", { name: /Sipariş no/ }));
    expect(shownOrderNos()).toEqual(["SIP-001", "SIP-002", "SIP-003"]);
    await userEvent.click(screen.getByRole("button", { name: /Sipariş no/ }));
    expect(shownOrderNos()).toEqual(["SIP-003", "SIP-002", "SIP-001"]);
  });

  it("§8 oluşturma tarihi yoksa hücre '—'", async () => {
    // `orderDate` anahtarı HİÇ yok — eski backend yanıtı.
    listOpenOrders.mockResolvedValue({ success: true, data: [order("o9", "SIP-009")] });
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} />);
    const row = (await screen.findByText("SIP-009")).closest("tr")!;
    const cells = row.querySelectorAll("td");
    expect(cells[2]!.textContent).toBe("—");
  });

  it("§9 'Termini geçmiş' süzgeci; gizlenen seçim çip olarak çıkar", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set(["o1"])} onToggle={vi.fn()} />);
    await screen.findByText("SIP-001");
    await userEvent.click(screen.getByRole("button", { name: /Termini geçmiş \(1\)/ }));
    expect(shownOrderNos()).toEqual(["SIP-002"]);
    const chips = document.querySelectorAll("[data-hidden-selected]");
    expect([...chips].map((c) => c.textContent)).toEqual(["SIP-001"]);
  });

  it("§10 satıra tık seçer; kutuya tık tek kez tetikler", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    const onToggle = vi.fn();
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={onToggle} />);
    await userEvent.click(await screen.findByText("SIP-002"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenLastCalledWith("o2");
    await userEvent.click(screen.getByRole("checkbox", { name: "SIP-001 seç" }));
    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(onToggle).toHaveBeenLastCalledWith("o1");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// BEKÇİ — "Bu çuvallar için üretildi" (iş emri siparişi, 2026-12-03)
//   §11 İş emri siparişi rozetli ve FIFO'dan bağımsız EN ÜSTTE.
//   §12 Aynı kumaşta BAŞKA sipariş seçilip iş emri siparişi seçilmezse uyarı.
//   §13 Alan yoksa (eski backend) rozet yok, sıra bugünkü FIFO, uyarı yok.
// ═══════════════════════════════════════════════════════════════════════════
describe("ShipmentOrderSelect — iş emri siparişi", () => {
  const data = [
    order("o1", "SIP-001", { orderDate: "2026-09-01T09:00:00.000Z" }),
    order("o2", "SIP-002", { orderDate: "2026-10-26T09:00:00.000Z" }),
  ];
  const producedFor = [
    {
      orderId: "o2", orderNumber: "SIP-002", status: "OPEN", customerId: "c1", customerName: "ACME", branchId: null,
      meters: 1893, rollCount: 47, specs: [{ itemId: "i-PATOS", colorId: null }],
    },
  ];

  it("§11 iş emri siparişi rozetli ve en üstte", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    renderWithProviders(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set()} onToggle={vi.fn()} producedFor={producedFor} />,
    );
    await screen.findByText("SIP-001");
    expect(shownOrderNos()).toEqual(["SIP-002", "SIP-001"]);
    const row = screen.getByText("SIP-002").closest("tr")!;
    expect(row.textContent).toMatch(/Bu çuvallar için üretildi/);
    expect(screen.getByText("SIP-001").closest("tr")!.textContent).not.toMatch(/üretildi/);
  });

  it("§12 başka sipariş seçili, iş emri siparişi seçili değil → uyarı; seçilince kalkar", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    const { rerender } = renderWithProviders(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set(["o1"])} onToggle={vi.fn()} producedFor={producedFor} />,
    );
    expect(await screen.findByText("Bu çuvaldaki toplar SIP-002 için üretildi — o sipariş seçili değil.")).toBeTruthy();
    rerender(
      <ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set(["o1", "o2"])} onToggle={vi.fn()} producedFor={producedFor} />,
    );
    await waitFor(() => expect(screen.queryByText(/için üretildi — o sipariş seçili değil/)).toBeNull());
  });

  it("§13 alan yoksa bugünkü davranış: FIFO sıra, rozet ve uyarı yok", async () => {
    listOpenOrders.mockResolvedValue({ success: true, data });
    renderWithProviders(<ShipmentOrderSelect customerId="c1" branchId={null} selectedIds={new Set(["o1"])} onToggle={vi.fn()} />);
    await screen.findByText("SIP-001");
    expect(shownOrderNos()).toEqual(["SIP-001", "SIP-002"]);
    expect(screen.queryByText(/üretildi/)).toBeNull();
  });
});
