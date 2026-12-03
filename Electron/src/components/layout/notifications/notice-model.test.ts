// Yeni bildirimin NEREDE gösterileceği (önde → baloncuk, arkada → köşe; asla ikisi) ve baloncuk yığını.
import { describe, expect, it } from "vitest";
import { isForeground, pickFreshDeliveries, routeNotices } from "./inbox-model";
import { EMPTY_STACK, MAX_BUBBLES, dropBubble, pushBubbles } from "./notice-bubbles";
import type { InboxItem } from "./types";

function mk(id: string, over: Partial<InboxItem> = {}): InboxItem {
  return {
    id,
    eventId: `ev-${id}`,
    kind: "yeni-siparis",
    topic: "siparisler",
    entityId: `ent-${id}`,
    authorName: "Ayşe",
    title: `Başlık ${id}`,
    body: `Gövde ${id}`,
    route: null,
    createdAt: "2026-12-03T09:00:00.000Z",
    readAt: null,
    ...over,
  };
}

describe("isForeground", () => {
  it("görünür + odakta → önde; biri eksikse arkada", () => {
    expect(isForeground({ visibilityState: "visible", hasFocus: () => true })).toBe(true);
    expect(isForeground({ visibilityState: "visible", hasFocus: () => false })).toBe(false);
    expect(isForeground({ visibilityState: "hidden", hasFocus: () => true })).toBe(false);
  });
});

describe("routeNotices", () => {
  const fresh = [mk("a"), mk("b")];

  it("önde → yalnız uygulama içi, köşe bildirimi YOK", () => {
    expect(routeNotices(fresh, true)).toEqual({ inApp: fresh, desktop: [] });
  });

  it("arkada → yalnız köşe bildirimi, baloncuk YOK", () => {
    const r = routeNotices(fresh, false);
    expect(r.inApp).toEqual([]);
    expect(r.desktop).toEqual([{ type: "single", item: fresh[0] }, { type: "single", item: fresh[1] }]);
  });

  it("hiçbir durumda iki kanal birden dolmaz", () => {
    for (const fg of [true, false]) {
      for (const n of [1, 3, 5]) {
        const r = routeNotices(Array.from({ length: n }, (_, i) => mk(`x${i}`)), fg);
        expect(r.inApp.length > 0 && r.desktop.length > 0).toBe(false);
        expect(r.inApp.length > 0 || r.desktop.length > 0).toBe(true);
      }
    }
  });
});

describe("pickFreshDeliveries", () => {
  it("ilk yükleme yeni saymaz; ikinci yoklamada aynı teslim tekrar yeni değildir", () => {
    const first = pickFreshDeliveries(null, [mk("a")], true);
    expect(first.fresh).toEqual([]);
    const second = pickFreshDeliveries(first.seen, [mk("n"), mk("a")], true);
    expect(second.fresh.map((i) => i.id)).toEqual(["n"]);
    expect(pickFreshDeliveries(second.seen, [mk("n"), mk("a")], true).fresh).toEqual([]);
  });

  it("okunmuş ya da şalter kapalı → yeni sayılmaz", () => {
    const { seen } = pickFreshDeliveries(null, [], true);
    expect(pickFreshDeliveries(seen, [mk("r", { readAt: "2026-12-03T10:00:00Z" })], true).fresh).toEqual([]);
    expect(pickFreshDeliveries(seen, [mk("k")], false).fresh).toEqual([]);
  });
});

describe("pushBubbles", () => {
  it(`en fazla ${MAX_BUBBLES} baloncuk; fazlası +N`, () => {
    const s = pushBubbles(EMPTY_STACK, ["p", "q", "r", "s", "t"].map((id) => mk(id)));
    expect(s.items.map((i) => i.id)).toEqual(["p", "q", "r"]);
    expect(s.overflow).toBe(2);
  });

  it("yeni gelen üste; taşan eski +N'ye eklenir; aynı teslim iki kez girmez", () => {
    let s = pushBubbles(EMPTY_STACK, [mk("a"), mk("b"), mk("c")]);
    s = pushBubbles(s, [mk("d"), mk("a")]);
    expect(s.items.map((i) => i.id)).toEqual(["d", "a", "b"]);
    expect(s.overflow).toBe(1);
  });

  it("tek baloncuk kapatılınca +N değişmez", () => {
    const s = dropBubble({ items: [mk("a"), mk("b")], overflow: 4 }, "a");
    expect(s).toEqual({ items: [mk("b")], overflow: 4 });
  });
});
