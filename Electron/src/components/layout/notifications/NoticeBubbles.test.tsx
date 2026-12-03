// Uygulama içi bildirim baloncuğu (pencere önde) + satırdan tek tek okundu. Sahte zamanlayıcı: yoklama 15 sn,
// baloncuk ömrü 8 sn. Köşe bildirimiyle çakışma kararı `notice-model.test.ts`te (saf).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { InboxItem, InboxPage } from "./types";
import { NotificationInboxBell } from "./NotificationInboxBell";
import { BUBBLE_EXIT_MS, BUBBLE_LIFETIME_MS } from "./notice-bubbles";
import { INBOX_POLL_MS } from "./useNotificationInbox";

const get = vi.fn();
const post = vi.fn();
const openTab = vi.fn();
const show = vi.fn();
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

let inbox: InboxPage;
function setItems(items: InboxItem[]) {
  inbox = { items, unreadCount: items.filter((i) => !i.readAt).length, enabled: true, nextCursor: null, hasMore: false, limit: 20 };
}

let foreground = true;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  foreground = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => foreground);
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  setItems([item("a")]);
  get.mockReset().mockImplementation(() => Promise.resolve({ data: { success: true, data: inbox } }));
  post.mockReset().mockResolvedValue({ data: { success: true, data: { id: "x", readAt: "t", unreadCount: 0 } } });
  openTab.mockReset();
  show.mockReset().mockResolvedValue(true);
  (window as unknown as { api: unknown }).api = { desktopNotification: { show, onClicked: () => () => undefined } };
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

/** Ömür dolar, sonra solarak çıkış biter (React her act sonunda yeni zamanlayıcıyı kurar → iki adım). */
async function expire() {
  await act(() => vi.advanceTimersByTimeAsync(BUBBLE_LIFETIME_MS));
  await act(() => vi.advanceTimersByTimeAsync(BUBBLE_EXIT_MS));
}

/** İlk yükleme (a) → sonraki yoklamada `fresh` gelir. */
async function arrive(fresh: InboxItem[]) {
  renderWithProviders(<NotificationInboxBell />);
  await screen.findByTestId("bildirim-rozeti");
  expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
  setItems([...fresh, item("a")]);
  await poll();
}

describe("uygulama içi baloncuk", () => {
  it("yeni teslimde çıkar (ilk yüklemede değil), zil nabız atar, ikinci yoklamada tekrar çıkmaz", async () => {
    await arrive([item("n")]);
    expect(screen.getAllByTestId("bildirim-baloncugu")).toHaveLength(1);
    expect(screen.getByText("Bildirim n")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bildirimler/ })).toHaveAttribute("data-pulse", "true");
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    await act(() => vi.advanceTimersByTimeAsync(BUBBLE_EXIT_MS));
    await poll();
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
    expect(show).not.toHaveBeenCalled();
  });

  it(`${BUBBLE_LIFETIME_MS / 1000} sn sonra solar; fare üstündeyken kalır`, async () => {
    await arrive([item("n"), item("m")]);
    const [first] = screen.getAllByTestId("bildirim-baloncugu");
    fireEvent.mouseEnter(first!);
    await expire();
    expect(screen.getAllByTestId("bildirim-baloncugu")).toHaveLength(1);
    expect(screen.getByText("Bildirim n")).toBeInTheDocument();
    fireEvent.mouseLeave(first!);
    await expire();
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
  });

  it("X yalnız kapatır, okundu ÇAĞRILMAZ ve gezinme olmaz", async () => {
    await arrive([item("n")]);
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    await act(() => vi.advanceTimersByTimeAsync(BUBBLE_EXIT_MS));
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
    expect(post).not.toHaveBeenCalled();
    expect(openTab).not.toHaveBeenCalled();
  });

  it("tık → okundu + ilgili kayda gidiş", async () => {
    await arrive([item("n", { kind: "yeni-is-emri", entityId: "wo-7" })]);
    fireEvent.click(screen.getByRole("button", { name: /Bildirim n/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bildirimler/n/okundu"));
    expect(openTab).toHaveBeenCalledWith("/operations/work-orders/wo-7");
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
  });

  it("5 yeni → 3 baloncuk + '+2 yeni bildirim'; ona tık zil listesini açar", async () => {
    await arrive(["p", "q", "r", "s", "t"].map((id) => item(id)));
    const bubbles = screen.getAllByTestId("bildirim-baloncugu");
    expect(bubbles).toHaveLength(4);
    expect(within(bubbles[3]!).getByText("+2 yeni bildirim")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+2 yeni bildirim" }));
    expect(await screen.findByRole("region", { name: "Bugün" })).toBeInTheDocument();
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
  });

  it("pencere arkadayken baloncuk yok, köşe bildirimi çıkar", async () => {
    foreground = false;
    await arrive([item("n")]);
    expect(screen.queryByTestId("bildirim-baloncugu")).toBeNull();
    expect(show).toHaveBeenCalledTimes(1);
  });
});

describe("satırdan tek tek okundu", () => {
  it("okundu düğmesi markRead çağırır, kayda GİTMEZ; okunmuş satırda düğme yok", async () => {
    setItems([item("a"), item("c", { readAt: "2026-12-03T08:00:00Z" })]);
    renderWithProviders(<NotificationInboxBell />);
    await screen.findByTestId("bildirim-rozeti");
    fireEvent.click(screen.getByRole("button", { name: /Bildirimler/ }));
    const buttons = await screen.findAllByRole("button", { name: "Okundu işaretle" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bildirimler/a/okundu"));
    expect(openTab).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Bugün" })).toBeInTheDocument();
  });
});
