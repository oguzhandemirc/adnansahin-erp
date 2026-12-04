// Uygulama içi bildirim baloncukları: saf yığın modeli + durum hook'u (görünüm `NoticeBubbles.tsx`).
import { useCallback, useEffect, useRef, useState } from "react";
import type { InboxItem } from "./types";

/** Üst üste en fazla bu kadar baloncuk; fazlası tek "+N yeni bildirim" baloncuğunda sayılır. */
export const MAX_BUBBLES = 3;
/** Baloncuğun ekranda kalma süresi (fare üstündeyken durur). */
export const BUBBLE_LIFETIME_MS = 8_000;
/** Solarak çıkış süresi (CSS `notice-bubble-out` ile aynı). */
export const BUBBLE_EXIT_MS = 300;
/** Zildeki nabız halkasının süresi. */
export const BELL_PULSE_MS = 5_000;

export interface BubbleStack {
  /** En yeni üstte. */
  items: InboxItem[];
  /** Yığına sığmayan yeni sayısı (0 → "+N" baloncuğu yok). */
  overflow: number;
}

export const EMPTY_STACK: BubbleStack = { items: [], overflow: 0 };

/** Yeni gelenler üste eklenir; `MAX_BUBBLES`i aşan (en eskiler) "+N" sayısına düşer. Aynı teslim iki kez eklenmez. */
export function pushBubbles(stack: BubbleStack, fresh: readonly InboxItem[]): BubbleStack {
  const known = new Set(stack.items.map((i) => i.id));
  const all = [...fresh.filter((i) => !known.has(i.id)), ...stack.items];
  return { items: all.slice(0, MAX_BUBBLES), overflow: stack.overflow + Math.max(0, all.length - MAX_BUBBLES) };
}

/**
 * Baloncuk geliş anının kopyasını taşır; okundu durumu listedeki güncel satırdan okunur (baloncuğa tıklanıp
 * gidilecek kayıt yoksa baloncuk açık kalır ve okundu görünümüne geçer). Listede yoksa kopya aynen kalır.
 */
export function withLiveReadState(stack: BubbleStack, live: readonly InboxItem[]): BubbleStack {
  if (stack.items.length === 0) return stack;
  const byId = new Map(live.map((i) => [i.id, i]));
  let changed = false;
  const items = stack.items.map((it) => {
    const cur = byId.get(it.id);
    if (!cur || cur.readAt === it.readAt) return it;
    changed = true;
    return { ...it, readAt: cur.readAt };
  });
  return changed ? { ...stack, items } : stack;
}

export function dropBubble(stack: BubbleStack, id: string): BubbleStack {
  return { ...stack, items: stack.items.filter((i) => i.id !== id) };
}

/** Baloncuk yığını + zil nabzı. Kullanıcı ID'si değişince yığın boşalır. */
export function useNoticeBubbles(userId: string | null) {
  const [stack, setStack] = useState<BubbleStack>(EMPTY_STACK);
  const [pulse, setPulse] = useState(0);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setStack(EMPTY_STACK), [userId]);
  useEffect(() => () => {
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
  }, []);

  const push = useCallback((fresh: InboxItem[]) => {
    setStack((s) => pushBubbles(s, fresh));
    setPulse((n) => n + 1);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse(0), BELL_PULSE_MS);
  }, []);
  const dismiss = useCallback((id: string) => setStack((s) => dropBubble(s, id)), []);
  const dismissOverflow = useCallback(() => setStack((s) => ({ ...s, overflow: 0 })), []);
  const clear = useCallback(() => setStack(EMPTY_STACK), []);

  /** `pulse` 0 değilse zil nabız atar; her yeni gelişte artar (anahtar olarak animasyonu yeniden başlatır). */
  return { stack, pulse, push, dismiss, dismissOverflow, clear };
}

/** Kendi kendine kapanan baloncuğun zamanlayıcısı: süre dolunca solarak çıkar; fare üstündeyken durur. */
export function useAutoDismiss(onGone: () => void) {
  const [hover, setHover] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const goneRef = useRef(onGone);
  goneRef.current = onGone;

  useEffect(() => {
    if (hover || leaving) return;
    const t = setTimeout(() => setLeaving(true), BUBBLE_LIFETIME_MS);
    return () => clearTimeout(t);
  }, [hover, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => goneRef.current(), BUBBLE_EXIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return { leaving, onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) };
}
