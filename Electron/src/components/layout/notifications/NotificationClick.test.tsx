// Bildirime tıklama (2026-12-04 kullanıcı: "tıklayınca kayda gidilebilmeli; gidilemiyorsa kapanmasın, okundu olsun")
// ve "Tümünü okundu işaretle"nin uçtan uca panel davranışı (sayfalı liste dahil).
//
// NEGATİF SONDA (koşuldu, geri alındı):
//   • `openItem`deki `if (!route) return;` silindi → rotasız liste + baloncuk testleri kırmızı (2).
//   • Zildeki `withLiveReadState` sarmalı kaldırıldı → baloncuk "okundu görünümü" kırmızı (1).
//   • `patchItems` yalnız ilk sayfaya uygulandı → sayfalı "tümünü okundu" kırmızı (1).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderWithProviders } from "@/test/render";
import type { InboxItem, InboxPage } from "./types";
import { NotificationInboxBell } from "./NotificationInboxBell";
import { INBOX_POLL_MS, useNotificationInbox } from "./useNotificationInbox";

const get = vi.fn();
const post = vi.fn();
const openTab = vi.fn();
const show = vi.fn();
let clicked: ((tag: string) => void) | null = null;
vi.mock("./notice-sound", () => ({ playNoticeSound: () => undefined }));
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useTopLevelOpen: () => openTab }));
vi.mock("@/services/apiClient", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));
vi.mock("@/store/auth", () => ({
  useAuthStore: (sel: (s: { user: { userId: string } }) => unknown) => sel({ user: { userId: "u1" } }),
}));

function item(id: string, over: Partial<InboxItem> = {}): InboxItem {
  return {
    id,
    eventId: `ev-${id}`,
    kind: "yeni-siparis",
    topic: "siparisler",
    entityId: `ord-${id}`,
    authorName: "Ayşe",
    title: `Bildirim ${id}`,
    body: `Ayşe · Sipariş ${id}`,
    route: null,
    createdAt: new Date().toISOString(),
    readAt: null,
    ...over,
  };
}
/** Panelde karşılığı olmayan tür → `panelRouteFor` null. */
const NO_ROUTE = { kind: "bilinmeyen-tur" } as const;

let pages: InboxPage[];
function onePage(items: InboxItem[]) {
  pages = [{ items, unreadCount: items.filter((i) => !i.readAt).length, enabled: true, nextCursor: null, hasMore: false, limit: 20 }];
}

let foreground = true;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  foreground = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => foreground);
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  onePage([item("a")]);
  get.mockReset().mockImplementation((_url: string, cfg?: { params?: { cursor?: string } }) => {
    const p = cfg?.params?.cursor ? pages[1] : pages[0];
    return Promise.resolve({ data: { success: true, data: p } });
  });
  post.mockReset().mockImplementation((url: string) =>
    Promise.resolve({
      data: { success: true, data: url.endsWith("/tumu/okundu") ? { updated: 3, unreadCount: 0 } : { id: "x", readAt: "t", unreadCount: 0 } },
    }),
  );
  openTab.mockReset();
  show.mockReset().mockResolvedValue(true);
  clicked = null;
  (window as unknown as { api: unknown }).api = {
    desktopNotification: {
      show,
      onClicked: (cb: (tag: string) => void) => {
        clicked = cb;
        return () => (clicked = null);
      },
    },
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  delete (window as unknown as { api?: unknown }).api;
});

async function poll() {
  await act(() => vi.advanceTimersByTimeAsync(INBOX_POLL_MS));
}

async function arrive(fresh: InboxItem[]) {
  renderWithProviders(<NotificationInboxBell />);
  await screen.findByTestId("bildirim-rozeti");
  onePage([...fresh, item("a")]);
  await poll();
}

describe("tıklama — gidilecek kayıt YOKSA", () => {
  it("liste satırı: okundu olur, liste AÇIK kalır, gezinme yok", async () => {
    onePage([item("x", NO_ROUTE), item("a")]);
    renderWithProviders(<NotificationInboxBell />);
    await screen.findByTestId("bildirim-rozeti");
    fireEvent.click(screen.getByRole("button", { name: /Bildirimler/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Bildirim x/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bildirimler/x/okundu"));
    expect(openTab).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Bugün" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /Bildirim x/ })).not.toHaveAttribute("data-unread"));
  });

  it("baloncuk: okundu olur, KAPANMAZ ve okundu görünümüne geçer", async () => {
    await arrive([item("x", NO_ROUTE)]);
    const bubble = screen.getByTestId("bildirim-baloncugu");
    expect(bubble).not.toHaveAttribute("data-read");
    fireEvent.click(screen.getByRole("button", { name: /Bildirim x/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bildirimler/x/okundu"));
    expect(openTab).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("bildirim-baloncugu")).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId("bildirim-baloncugu")).toHaveAttribute("data-read", "true"));
  });
});

describe("tıklama — gidilecek kayıt VARSA", () => {
  it("baloncuk: okundu + kapanır + sipariş odağıyla açılır", async () => {
    await arrive([item("n")]);
    fireEvent.click(screen.getByRole("button", { name: /Bildirim n/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bildirimler/n/okundu"));
    expect(openTab).toHaveBeenCalledWith("/operations/orders?focus=ord-n");
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
  });

  it("pencere arkadayken köşe bildirimi → tık: okundu + kayda gidiş (zil üzerinden uçtan uca)", async () => {
    foreground = false;
    await arrive([item("w", { kind: "yeni-sevk", entityId: "sh-1" })]);
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ tag: "teslim:w" }));
    foreground = true;
    act(() => clicked?.("teslim:w"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bildirimler/w/okundu"));
    expect(openTab).toHaveBeenCalledWith("/operations/shipments/sh-1");
  });
});

describe("Tümünü okundu işaretle", () => {
  it("zil: uç çağrılır, rozet kalkar, bütün satırlar okundu görünümüne geçer", async () => {
    onePage([item("a"), item("b"), item("c", { readAt: "2026-12-01T08:00:00Z" })]);
    renderWithProviders(<NotificationInboxBell />);
    await screen.findByTestId("bildirim-rozeti");
    await userEvent.click(screen.getByRole("button", { name: /Bildirimler/ }));
    expect(screen.getAllByRole("button", { name: "Okundu işaretle" })).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: /Tümünü okundu işaretle/ }));
    expect(post).toHaveBeenCalledWith("/api/bildirimler/tumu/okundu");
    await waitFor(() => expect(screen.queryByTestId("bildirim-rozeti")).toBeNull());
    expect(screen.queryAllByRole("button", { name: "Okundu işaretle" })).toHaveLength(0);
    expect(document.querySelectorAll("[data-unread]")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Tümünü okundu işaretle/ })).toBeNull();
  });

  it("sayfalı liste: yüklenmiş SONRAKİ sayfalar da okundu, okunmamış 0", async () => {
    pages = [
      { items: [item("a"), item("b")], unreadCount: 3, enabled: true, nextCursor: "c1", hasMore: true, limit: 2 },
      { items: [item("d")], unreadCount: 3, enabled: true, nextCursor: null, hasMore: false, limit: 2 },
    ];
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useNotificationInbox(), { wrapper });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => result.current.fetchMore());
    await waitFor(() => expect(result.current.items).toHaveLength(3));
    act(() => result.current.markAllRead());
    await waitFor(() => expect(result.current.unreadCount).toBe(0));
    expect(result.current.items.every((i) => i.readAt !== null)).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
