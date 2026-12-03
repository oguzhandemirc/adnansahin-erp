// =============================================================================
// BEKÇİ — geri tuşu, çıkış ve güncelleme kurulumu kaydedilmemiş formu SORMADAN atmaz
// =============================================================================
// unsaved-guard.test.tsx'in devamı (gezinme + sekme kapatma orada).
//  b1 PageHeader geri oku, kirli sekme → "leave" sorusu ("Yeni sekmede aç" YOK);
//     Vazgeç ⇒ onBack çağrılmaz, "Değişiklikleri at ve geç" ⇒ çağrılır
//  b2 PageHeader geri oku, kirli değil → sorusuz geri
//  b3 Alt+← / fare geri yolu (`guardedBackActive`): kirliyse sorar, onayla backActive;
//     geri gidecek adım yoksa hiç sormaz
//  l1 kullanıcı çıkışı: kirli sekmelerin HEPSİ listelenir; Vazgeç ⇒ çıkış yok, "Çıkış yap" ⇒ çıkış
//  l2 kirli yoksa çıkış sorusuz
//  u1 güncelleme kapısı, kirli form: "Şimdi kur" install ÇAĞIRMAZ, kartta liste;
//     "Sonra" ⇒ kapı küçülür (panel açık), oradan "Şimdi kur" ⇒ yine sorar ⇒ onayla install
//  u2 kirli yoksa "Şimdi kur" doğrudan install
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03):
//  ⑤ PageHeader `goBack` kapısız (`goBackNow`) yapılınca b1 KIRMIZI (1/7).
//  ⑥ `guardedLogout` sormadan `logout` çağırınca l1 KIRMIZI (1/7).
//  ⑦ UpdateGate düğmesi `kurIste` yerine doğrudan `kur`a bağlanınca u1 KIRMIZI (1/7).
//  ⑧ `guardedBackActive` derinlik kontrolü silinince b3 KIRMIZI (1/7).
// =============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

vi.mock("@/components/layout/tabs/tab-routers", () => ({
  getTabRouter: vi.fn(),
  navigateTabRouter: vi.fn(() => true),
  goBackTabRouter: vi.fn(() => true),
  disposeTabRouter: vi.fn(),
}));
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => ({ favorites: [], isFavorite: () => false, toggleFavorite: vi.fn(), reorderFavorites: vi.fn() }),
}));
const install = vi.fn();
vi.mock("@/hooks/useUpdater", () => ({
  useUpdater: () => ({
    status: { enabled: true, state: "ready", currentVersion: "1.0.0", newVersion: "1.0.1" },
    check: vi.fn(),
    install,
    setFeedUrl: vi.fn(),
  }),
}));
vi.mock("@/hooks/useClientPolicy", () => ({ useClientPolicy: () => null }));

const { useTabsStore } = await import("@/store/tabs");
const { goBackTabRouter } = await import("@/components/layout/tabs/tab-routers");
const { useUnsavedChanges, resetUnsavedForTests } = await import("./unsaved-changes");
const { guardedBackActive, guardedLogout } = await import("./unsaved-guard");
const { UnsavedChangesDialog } = await import("./UnsavedChangesDialog");
const { TabIdProvider } = await import("./tab-active");
const { trackTabLocation, forgetTab } = await import("./history-depth");
const { PageHeader } = await import("@/components/layout/PageHeader");
const { UpdateGate } = await import("@/components/layout/UpdateGate");

const TITLE = "Kaydedilmemiş değişiklikler var";
const st = () => useTabsStore.getState();

/** Kirli bir form yerine geçer: sekmesine `label` adıyla kirlilik bildirir. */
function Dirty({ label, dirty = true }: { label: string; dirty?: boolean }) {
  useUnsavedChanges(dirty, label);
  return null;
}

function openTab(path: string): string {
  st().openTab(path, { forceNew: true });
  return st().activeId!;
}

beforeEach(() => {
  useTabsStore.setState({ tabs: [], activeId: null });
  resetUnsavedForTests();
  install.mockClear();
  vi.mocked(goBackTabRouter).mockClear();
});

function renderHeader(tabId: string, dirty: boolean, onBack: () => void) {
  const router = createMemoryRouter(
    [
      {
        path: "/operations/work-orders/new",
        element: (
          <TabIdProvider value={tabId}>
            <Dirty label="İş emri formu" dirty={dirty} />
            <PageHeader title="Yeni İş Emri" onBack={onBack} />
          </TabIdProvider>
        ),
      },
    ],
    { initialEntries: ["/operations/work-orders/new"] },
  );
  render(
    <>
      <RouterProvider router={router} />
      <UnsavedChangesDialog />
    </>,
  );
}

describe("geri", () => {
  it("b1 · kirli sekmede geri oku sorar; Vazgeç kalır, at ve geç gider", async () => {
    const id = openTab("/operations/work-orders/new");
    const onBack = vi.fn();
    renderHeader(id, true, onBack);
    fireEvent.click(screen.getByRole("button", { name: "Geri" }));
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
    expect(screen.getByText(/Geri giderseniz/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Yeni sekmede aç" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(onBack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Geri" }));
    fireEvent.click(await screen.findByRole("button", { name: "Değişiklikleri at ve geç" }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
  });

  it("b2 · kirli değilse geri oku sorusuz", () => {
    const id = openTab("/operations/work-orders/new");
    const onBack = vi.fn();
    renderHeader(id, false, onBack);
    fireEvent.click(screen.getByRole("button", { name: "Geri" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it("b3 · Alt+← yolu: adım yoksa sormaz; adım varsa sorar, onayla geri", async () => {
    const id = openTab("/operations/work-orders/new");
    render(
      <>
        <TabIdProvider value={id}>
          <Dirty label="İş emri formu" />
        </TabIdProvider>
        <UnsavedChangesDialog />
      </>,
    );
    forgetTab(id);
    act(() => guardedBackActive());
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();

    trackTabLocation(id, "k0", "POP");
    trackTabLocation(id, "k1", "PUSH");
    act(() => guardedBackActive());
    fireEvent.click(await screen.findByRole("button", { name: "Değişiklikleri at ve geç" }));
    await waitFor(() => expect(goBackTabRouter).toHaveBeenCalledWith(id));
    forgetTab(id);
  });
});

describe("çıkış", () => {
  it("l1 · kirli sekmelerin hepsi listelenir; Vazgeç çıkmaz, Çıkış yap çıkar", async () => {
    const a = openTab("/operations/work-orders/new");
    const b = openTab("/operations/orders");
    render(
      <>
        <TabIdProvider value={a}>
          <Dirty label="İş emri formu" />
        </TabIdProvider>
        <TabIdProvider value={b}>
          <Dirty label="Sipariş formu" />
        </TabIdProvider>
        <UnsavedChangesDialog />
      </>,
    );
    const logout = vi.fn();
    act(() => guardedLogout(logout));
    expect(await screen.findByText(/Çıkış yaparsanız/)).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([expect.stringContaining("İş emri formu"), expect.stringContaining("Sipariş formu")]);
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(logout).not.toHaveBeenCalled();

    act(() => guardedLogout(logout));
    fireEvent.click(await screen.findByRole("button", { name: "Çıkış yap" }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it("l2 · kirli yoksa çıkış sorusuz", () => {
    openTab("/operations/orders");
    render(<UnsavedChangesDialog />);
    const logout = vi.fn();
    guardedLogout(logout);
    expect(logout).toHaveBeenCalledTimes(1);
  });
});

describe("güncelleme kurulumu", () => {
  it("u1 · kirli formda Şimdi kur önce sorar; Sonra kapıyı küçültür; onayla kurar", async () => {
    const id = openTab("/operations/work-orders/new");
    render(
      <>
        <TabIdProvider value={id}>
          <Dirty label="İş emri formu" />
        </TabIdProvider>
        <UpdateGate girisEkrani={false} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Şimdi kur ve yeniden başlat/ }));
    expect(install).not.toHaveBeenCalled();
    expect(screen.getByText(/İş emri formu/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sonra" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("sonra kurulacak");
    expect(install).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Şimdi kur" }));
    fireEvent.click(screen.getByRole("button", { name: /Güncellemeyi şimdi kur/ }));
    expect(install).toHaveBeenCalledTimes(1);
  });

  it("u2 · kirli yoksa Şimdi kur doğrudan kurar", () => {
    openTab("/operations/orders");
    render(<UpdateGate girisEkrani={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Şimdi kur ve yeniden başlat/ }));
    expect(install).toHaveBeenCalledTimes(1);
  });
});
