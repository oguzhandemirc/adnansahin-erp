// Yeni baloncuk sesi: yeni → bir kez · aynı anda çok → bir kez · ilk yükleme → yok · ayar kapalı → yok ·
// 3 sn içinde ikinci → yok. Ses üretimi (`notice-sound.ts`) taklit edilir; Web Audio jsdom'da yok.
//
// NEGATİF SONDA (koşuldu, geri alındı):
//   • `NotificationInboxBell`deki `ringSound()` çağrısı silindi → "yeni teslim", "aynı anda iki",
//     "sonraki yoklama" kırmızı (3).
//   • `useNoticeSound`taki ayar kapısı (`enabledRef`) silindi → "ayar KAPALI" kırmızı (1).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderWithProviders } from "@/test/render";
import type { InboxItem, InboxPage } from "./types";
import { NotificationInboxBell } from "./NotificationInboxBell";
import { INBOX_POLL_MS } from "./useNotificationInbox";
import { NOTICE_SOUND_MIN_GAP_MS, noticeSoundEnabled, soundGapOk, useNoticeSound } from "./useNoticeSound";

const play = vi.fn();
vi.mock("./notice-sound", () => ({ playNoticeSound: () => play() }));

const get = vi.fn();
vi.mock("@/components/layout/tabs/use-tab-target", () => ({ useTopLevelOpen: () => vi.fn() }));
vi.mock("@/services/apiClient", () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn() },
}));
vi.mock("@/store/auth", () => ({
  useAuthStore: (sel: (s: { user: { userId: string } }) => unknown) => sel({ user: { userId: "u1" } }),
}));

const STORE_KEY = "secure.config.workstation";

function item(id: string): InboxItem {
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
  };
}

let inbox: InboxPage;
function setItems(items: InboxItem[]) {
  inbox = { items, unreadCount: items.filter((i) => !i.readAt).length, enabled: true, nextCursor: null, hasMore: false, limit: 20 };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(document, "hasFocus").mockImplementation(() => true);
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  setItems([item("a")]);
  get.mockReset().mockImplementation(() => Promise.resolve({ data: { success: true, data: inbox } }));
  play.mockReset();
  window.localStorage.removeItem(STORE_KEY);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  window.localStorage.removeItem(STORE_KEY);
});

async function poll() {
  await act(() => vi.advanceTimersByTimeAsync(INBOX_POLL_MS));
}

async function firstLoad() {
  renderWithProviders(<NotificationInboxBell />);
  await screen.findByTestId("bildirim-rozeti");
}

describe("bildirim sesi — zil üzerinden", () => {
  it("ilk yüklemedeki eski bildirimler için ses YOK", async () => {
    setItems([item("a"), item("b"), item("c")]);
    await firstLoad();
    await poll();
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it("yeni teslim → baloncuk + bir kez ses", async () => {
    await firstLoad();
    setItems([item("n"), item("a")]);
    await poll();
    expect(screen.getAllByTestId("bildirim-baloncugu")).toHaveLength(1);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("aynı anda iki yeni → iki baloncuk, TEK ses", async () => {
    await firstLoad();
    setItems([item("n"), item("m"), item("a")]);
    await poll();
    expect(screen.getAllByTestId("bildirim-baloncugu")).toHaveLength(2);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("sonraki yoklamada (≥ 3 sn) gelen yeni yine çalar", async () => {
    await firstLoad();
    setItems([item("n"), item("a")]);
    await poll();
    setItems([item("m"), item("n"), item("a")]);
    await poll();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("bu bilgisayarda ayar KAPALI → baloncuk çıkar, ses yok", async () => {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ notifications: { sound: false } }));
    await firstLoad();
    setItems([item("n"), item("a")]);
    await poll();
    expect(screen.getAllByTestId("bildirim-baloncugu")).toHaveLength(1);
    expect(play).not.toHaveBeenCalled();
  });
});

describe("useNoticeSound — aralık kısıtı", () => {
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
  }

  it(`${NOTICE_SOUND_MIN_GAP_MS / 1000} sn içinde ikinci çağrı sessiz, sonrası çalar`, async () => {
    const { result } = renderHook(() => useNoticeSound(), { wrapper });
    act(() => result.current());
    await act(() => vi.advanceTimersByTimeAsync(NOTICE_SOUND_MIN_GAP_MS - 500));
    act(() => result.current());
    expect(play).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(500));
    act(() => result.current());
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("saf yardımcılar: varsayılan AÇIK, yalnız false kapatır; aralık sınırı", () => {
    expect(noticeSoundEnabled({})).toBe(true);
    expect(noticeSoundEnabled({ notifications: {} })).toBe(true);
    expect(noticeSoundEnabled({ notifications: { sound: true } })).toBe(true);
    expect(noticeSoundEnabled({ notifications: { sound: false } })).toBe(false);
    expect(soundGapOk(null, 0)).toBe(true);
    expect(soundGapOk(1_000, 1_000 + NOTICE_SOUND_MIN_GAP_MS - 1)).toBe(false);
    expect(soundGapOk(1_000, 1_000 + NOTICE_SOUND_MIN_GAP_MS)).toBe(true);
  });
});
