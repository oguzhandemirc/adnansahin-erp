// =============================================================================
// Bekçi: YANLIŞ SİPARİŞE SAYILAN SEVKLER sekmesi (2026-12-03, sunucu 511328f7)
//   §1 Liste çizimi: sevkiyat · çuval · metre (TR sayı) · şu an sayıldığı sipariş + kalem · asıl sipariş.
//   §2 Çok adaylı satır "Seçim gerekli": hedef seçilmeden İŞARETLENEMEZ; "Seç" modalı → hedef seçilir.
//   §3 Önizleme: /preview doğru taşıma listesiyle; önce→sonra metre + Türkçe durum; aşım uyarısı;
//      gerekçe < 10 karakterde Onayla KAPALI.
//   §4 Uygula: gövde { moves, reason, clientToken }; belirsiz hatadan (ağ) sonra tekrar denemede AYNI token;
//      409 ALLOCATION_STALE → liste tazelenir.
//   §5 İzin yoksa sekme yok.
//
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03 — üçü de KIRMIZI verdi, geri alındı):
//   ① `MisallocatedTable` Checkbox'tan `disabled={!target}` silinince §2 "işaretlenemez" vakası düştü.
//   ② `MisallocationPreviewDialog` mutationFn'de `attempt.token()` yerine `crypto.randomUUID()` yazılınca
//      §4 "aynı token" vakası düştü (diğer 8 vaka YEŞİL kaldı — sonda dar).
//   ③ `AllocationRepairPage`'de sekme tetikleyicisinden `canMisallocated &&` silinince §5 düştü.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { matchesPermission } from "@/types/auth";
import { MisallocatedTab } from "./MisallocatedTab";
import { AllocationRepairPage } from "./AllocationRepairPage";
import type { CorrectionResult, MisallocatedRow } from "./misallocatedService";

const get = vi.fn();
const post = vi.fn();
let perms: string[] = [];

vi.mock("@/services/apiClient", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({
    hasPermission: (p: string) => matchesPermission(perms, p),
    hasAnyPermission: (ps: string[]) => ps.some((p) => matchesPermission(perms, p)),
  }),
}));
vi.mock("@/components/forms/CustomerPickerField", () => ({
  CustomerPickerField: ({ onChange }: { onChange: (id: string | null) => void }) => (
    <button type="button" onClick={() => onChange("c-1")}>
      Müşteri seç (liste)
    </button>
  ),
}));
vi.mock("@/components/layout/PageHeader", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const TEK: MisallocatedRow = {
  allocationId: "a1",
  shipmentId: "sh-1",
  shipmentNo: "SVK-1",
  dispatchedAt: "2026-11-20T10:00:00Z",
  customerId: "c-1",
  customerName: "TEST MUSTERI",
  sackId: "s-1",
  sackNo: "C-10",
  qty: 125.5,
  itemName: "Kumaş X",
  colorName: "Lacivert",
  width: 180,
  current: { orderLineId: "l-yanlis", orderId: "o-yanlis", orderNumber: "SIP-YANLIS" },
  candidates: [
    {
      orderLineId: "l-dogru",
      orderId: "o-dogru",
      orderNumber: "SIP-DOGRU",
      quantity: 1000,
      shippedQty: 200,
      orderStatus: "PARTIAL_SHIPPED",
      manualClosed: false,
    },
  ],
  suggestedOrderLineId: "l-dogru",
  needsChoice: false,
};

const COK: MisallocatedRow = {
  ...TEK,
  allocationId: "b1",
  shipmentNo: "SVK-2",
  sackNo: "C-20",
  qty: 80,
  candidates: [
    {
      orderLineId: "l-a",
      orderId: "o-a",
      orderNumber: "SIP-A",
      quantity: 500,
      shippedQty: 0,
      orderStatus: "APPROVED",
      manualClosed: false,
    },
    {
      orderLineId: "l-b",
      orderId: "o-b",
      orderNumber: "SIP-B",
      quantity: 300,
      shippedQty: 300,
      orderStatus: "COMPLETED",
      manualClosed: true,
    },
  ],
  suggestedOrderLineId: null,
  needsChoice: true,
};

const SONUC: CorrectionResult = {
  moves: [
    {
      allocationId: "a1",
      shipmentId: "sh-1",
      shipmentNo: "SVK-1",
      sackNo: "C-10",
      qty: 125.5,
      from: { orderLineId: "l-yanlis", orderId: "o-yanlis", orderNumber: "SIP-YANLIS" },
      to: {
        orderLineId: "l-dogru",
        orderId: "o-dogru",
        orderNumber: "SIP-DOGRU",
        quantity: 1000,
        shippedQtyAfter: 1100,
      },
      exceedsLine: true,
    },
  ],
  orders: [
    {
      orderId: "o-dogru",
      orderNumber: "SIP-DOGRU",
      before: { orderNumber: "SIP-DOGRU", shippedQty: 200, status: "PARTIAL_SHIPPED", manualClosed: false },
      after: { orderNumber: "SIP-DOGRU", shippedQty: 325.5, status: "PARTIAL_SHIPPED", manualClosed: false },
    },
    {
      orderId: "o-yanlis",
      orderNumber: "SIP-YANLIS",
      before: { orderNumber: "SIP-YANLIS", shippedQty: 400, status: "COMPLETED", manualClosed: false },
      after: { orderNumber: "SIP-YANLIS", shippedQty: 274.5, status: "PARTIAL_SHIPPED", manualClosed: false },
    },
  ],
  shipments: [
    {
      shipmentId: "sh-1",
      shipmentNo: "SVK-1",
      addedOrderIds: ["o-dogru"],
      removedOrderIds: ["o-yanlis"],
      documentVersion: null,
    },
  ],
};

function listeYanit(rows: MisallocatedRow[]) {
  return { data: { success: true, data: rows, pagination: { nextCursor: null, hasMore: false, limit: 50 } } };
}

const misallocatedGets = () => get.mock.calls.filter((c) => c[0] === "/api/shipping/repair/misallocated");

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  perms = ["shipping:repair-allocation"];
  get.mockImplementation((url: string) =>
    Promise.resolve(
      url === "/api/shipping/repair/misallocated"
        ? listeYanit([TEK, COK])
        : { data: { success: true, data: [] } },
    ),
  );
  post.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: SONUC, message: "1 tahsis asıl siparişine taşındı" } }),
  );
});

const ciz = () => renderWithProviders(<MisallocatedTab scrollRoot={null} />);
const satir = (id: string) => screen.getByTestId(`satir-${id}`);

async function onizlemeyeGit() {
  ciz();
  await userEvent.click(await within(await screen.findByTestId("satir-a1")).findByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: /Düzelt \(1\)/ }));
  return screen.findByRole("dialog");
}

describe("yanlış siparişe sayılan sevkler — liste", () => {
  it("§1 satır: sevkiyat · çuval · TR metre · şu an sayıldığı sipariş + kalem · asıl sipariş", async () => {
    ciz();
    const r = within(await screen.findByTestId("satir-a1"));
    expect(r.getByText("SVK-1")).toBeInTheDocument();
    expect(r.getByText("20.11.2026")).toBeInTheDocument();
    expect(r.getByText("C-10")).toBeInTheDocument();
    expect(r.getByText("125,5 m")).toBeInTheDocument();
    expect(r.getByText("SIP-YANLIS")).toBeInTheDocument();
    expect(r.getByText("Kumaş X · Lacivert · 180 cm")).toBeInTheDocument();
    expect(r.getByText("SIP-DOGRU")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /eski kayıt silinmez, ters kayıtla kapatılır/ })).toBeInTheDocument();
  });

  it("§1 boş liste açıklayıcı boş durum gösterir; müşteri süzgeci sunucuya gider", async () => {
    get.mockResolvedValue(listeYanit([]));
    ciz();
    expect(await screen.findByText(/yanlış siparişe sayılmış sevk yok/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Müşteri seç (liste)" }));
    await waitFor(() =>
      expect(misallocatedGets().at(-1)?.[1]).toEqual({ params: { limit: 50, customerId: "c-1" } }),
    );
  });

  it("⭐ §2 'Seçim gerekli' satır hedef seçilmeden İŞARETLENEMEZ", async () => {
    ciz();
    const r = within(await screen.findByTestId("satir-b1"));
    expect(r.getByText("Seçim gerekli")).toBeInTheDocument();
    const kutu = r.getByRole("checkbox");
    expect(kutu).toBeDisabled();
    await userEvent.click(kutu);
    expect(kutu).not.toBeChecked();
    expect(screen.getByRole("button", { name: /Düzelt \(0\)/ })).toBeDisabled();
  });

  it("⭐ §2 'Seç' modalı adayları listeler; seçilen hedef satıra yazılır ve satır işaretlenir", async () => {
    ciz();
    await userEvent.click(within(await screen.findByTestId("satir-b1")).getByRole("button", { name: "Seç" }));
    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByTestId("aday-SIP-A")).toBeInTheDocument();
    expect(within(modal).getByText(/Hepsi gönderildi/)).toBeInTheDocument();
    await userEvent.click(within(modal).getByRole("button", { name: "SIP-B seç" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const r = within(satir("b1"));
    expect(r.getByText("SIP-B")).toBeInTheDocument();
    expect(r.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("button", { name: /Düzelt \(1\)/ })).toBeEnabled();
  });
});

describe("yanlış siparişe sayılan sevkler — önizleme ve uygulama", () => {
  it("⭐ §3 önizleme doğru listeyle; önce→sonra + Türkçe durum + aşım uyarısı; gerekçe < 10 → Onayla kapalı", async () => {
    const d = within(await onizlemeyeGit());
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/shipping/repair/misallocated/preview", {
        moves: [{ allocationId: "a1", toOrderLineId: "l-dogru" }],
      }),
    );
    const yanlis = await d.findByTestId("siparis-SIP-YANLIS");
    expect(yanlis).toHaveTextContent("400 m → 274,5 m");
    expect(yanlis).toHaveTextContent("Hepsi gönderildi → Bir kısmı gönderildi");
    expect(d.getByRole("alert")).toHaveTextContent(/sipariş miktarını aşacak/);

    const onay = d.getByRole("button", { name: "Onayla" });
    await userEvent.type(d.getByLabelText("Gerekçe"), "123456789");
    expect(onay).toBeDisabled();
    expect(d.getByTestId("reason-counter")).toHaveTextContent("9/10");
    await userEvent.type(d.getByLabelText("Gerekçe"), "0");
    expect(onay).toBeEnabled();
  });

  it("⭐ §4 apply gövdesi { moves, reason, clientToken }; ağ hatasından sonra tekrar denemede AYNI token", async () => {
    const d = within(await onizlemeyeGit());
    await d.findByTestId("siparis-SIP-DOGRU");
    post.mockImplementation((url: string) =>
      url.endsWith("/apply")
        ? Promise.reject(new Error("Network Error"))
        : Promise.resolve({ data: { success: true, data: SONUC } }),
    );
    await userEvent.type(d.getByLabelText("Gerekçe"), "sevk hatası");
    await userEvent.click(d.getByRole("button", { name: "Onayla" }));
    await waitFor(() => expect(post.mock.calls.filter((c) => c[0].endsWith("/apply"))).toHaveLength(1));

    post.mockImplementation(() =>
      Promise.resolve({ data: { success: true, data: SONUC, message: "tamam" } }),
    );
    await userEvent.click(await d.findByRole("button", { name: "Onayla" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const apply = post.mock.calls.filter((c) => c[0].endsWith("/apply"));
    expect(apply).toHaveLength(2);
    const [ilk, ikinci] = apply.map((c) => c[1] as { moves: unknown; reason: string; clientToken: string });
    expect(ilk).toEqual({
      moves: [{ allocationId: "a1", toOrderLineId: "l-dogru" }],
      reason: "sevk hatası",
      clientToken: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(ikinci?.clientToken).toBe(ilk?.clientToken);
  });

  it("§4 409 ALLOCATION_STALE → liste yeniden çekilir, diyalog kapanır", async () => {
    const d = within(await onizlemeyeGit());
    await d.findByTestId("siparis-SIP-DOGRU");
    const once = misallocatedGets().length;
    post.mockImplementation((url: string) =>
      url.endsWith("/apply")
        ? Promise.reject({ response: { status: 409, data: { details: { code: "ALLOCATION_STALE" } } } })
        : Promise.resolve({ data: { success: true, data: SONUC } }),
    );
    await userEvent.type(d.getByLabelText("Gerekçe"), "sevk hatası");
    await userEvent.click(d.getByRole("button", { name: "Onayla" }));
    await waitFor(() => expect(misallocatedGets().length).toBeGreaterThan(once));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("izin aynası — §5", () => {
  it("⭐ izin yoksa 'Yanlış siparişe sayılan' sekmesi çizilmez", () => {
    perms = [];
    renderWithProviders(<AllocationRepairPage />);
    expect(screen.getByRole("tab", { name: "Siparişe yazılamayan" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Yanlış siparişe sayılan" })).toBeNull();
  });

  it("izin varsa sekme çizilir", () => {
    renderWithProviders(<AllocationRepairPage />);
    expect(screen.getByRole("tab", { name: "Yanlış siparişe sayılan" })).toBeInTheDocument();
  });
});
