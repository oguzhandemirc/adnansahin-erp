// Panel zilinin saf kararları (test edilebilir; React yok).
import type { InboxItem, PreferenceItem } from "./types";

/** Rozet metni: 0 → null (rozet yok), 1-99 sayı, üstü "99+". */
export function badgeText(unread: number): string | null {
  if (!Number.isFinite(unread) || unread <= 0) return null;
  return unread > 99 ? "99+" : String(Math.trunc(unread));
}

/**
 * Bildirimin paneldeki hedefi `kind` + `entityId`den kurulur (telefon `route`u kullanılmaz).
 * Desen arama hedefleriyle aynı (`lib/search/search-targets.ts`): sipariş liste sayfasında
 * `?focus=` ile detay sheet'i açılır; iş emri ve sevkiyatın tam sayfa detayı vardır.
 * Tanınmayan tür → null (satır yalnız okundu olur, gezinme yok).
 * D6a: top ve fason türlerinde varlık (top / fason belgesi) için panel detay sayfası yoktur; ilgili iş emri
 * telefon rotasında (`/is-emirleri/<id>`) taşınır → iş emri detayı, iş emri yoksa liste/rapor ekranı.
 */
export function panelRouteFor(kind: string, entityId: string, route: string | null = null): string | null {
  if (!entityId) return null;
  const id = encodeURIComponent(entityId);
  const wo = /^\/is-emirleri\/([0-9a-fA-F-]{36})$/.exec(route ?? "")?.[1] ?? null;
  switch (kind) {
    case "yeni-siparis":
    case "siparis-iptal":
    case "siparis-tamamlandi":
      return `/operations/orders?focus=${id}`;
    case "yeni-is-emri":
      return `/operations/work-orders/${id}`;
    case "yeni-sevk":
    case "sevkiyat-cikti":
    case "sevkiyat-iptal":
      return `/operations/shipments/${id}`;
    case "fire-top-iptal":
      return wo ? `/operations/work-orders/${wo}` : "/operations/rolls";
    case "fason-gitti":
    case "fason-dondu":
      return wo ? `/operations/work-orders/${wo}` : "/reports/subcontract";
    case "ham-giris":
      return "/operations/goods-receipts";
    case "gun-sonu-ozeti":
      return "/reports/sales";
    default:
      return null;
  }
}

/** Köşe bildirimi: bu sayıdan FAZLA yeni varsa tek özet çıkar. */
export const DESKTOP_SUMMARY_THRESHOLD = 3;
/** Görülen kimlik kümesinin tavanı (uzun oturumda sınırsız büyümesin). */
const SEEN_CAP = 500;

export type DesktopNotice =
  | { type: "single"; item: InboxItem }
  | { type: "summary"; count: number };

export interface DesktopPick {
  notices: DesktopNotice[];
  seen: Set<string>;
}

/**
 * Hangi teslimler YENİ (köşe bildirimi ya da uygulama içi baloncuk için tek kaynak)?
 * - `seen === null` İLK yükleme: hiçbiri yeni değil, eldekiler "görüldü" sayılır (geçmiş yağmuru yok).
 * - Sonra: daha önce görülmemiş VE okunmamış teslimler yenidir; her teslim en fazla bir kez yeni sayılır.
 * - `enabled === false` (şalter kapalı): yeni sayılmaz ama görüldü sayılır (açılınca eski yığın yağmasın).
 */
export function pickFreshDeliveries(
  seen: ReadonlySet<string> | null,
  items: readonly InboxItem[],
  enabled: boolean,
): { fresh: InboxItem[]; seen: Set<string> } {
  const next = new Set(seen ?? []);
  const fresh: InboxItem[] = [];
  for (const it of items) {
    if (!seen?.has(it.id) && it.readAt === null) fresh.push(it);
    next.add(it.id);
  }
  if (next.size > SEEN_CAP) {
    const keep = [...next].slice(next.size - SEEN_CAP);
    next.clear();
    for (const k of keep) next.add(k);
  }
  return { fresh: seen && enabled ? fresh : [], seen: next };
}

/** Köşe bildirimleri: eşiği aşan sayıda yeni → tek özet ("N yeni bildirim"). */
export function desktopNoticesFor(fresh: readonly InboxItem[]): DesktopNotice[] {
  if (fresh.length === 0) return [];
  if (fresh.length > DESKTOP_SUMMARY_THRESHOLD) return [{ type: "summary", count: fresh.length }];
  return fresh.map((item) => ({ type: "single", item }));
}

/** Köşede hangi bildirimler gösterilir (`pickFreshDeliveries` + `desktopNoticesFor`). */
export function pickDesktopNotices(
  seen: ReadonlySet<string> | null,
  items: readonly InboxItem[],
  enabled: boolean,
): DesktopPick {
  const { fresh, seen: next } = pickFreshDeliveries(seen, items, enabled);
  return { notices: desktopNoticesFor(fresh), seen: next };
}

/** Pencere önde mi: görünür VE odakta. Arkada / simge durumunda → false. */
export function isForeground(doc: Pick<Document, "visibilityState" | "hasFocus">): boolean {
  return doc.visibilityState === "visible" && doc.hasFocus();
}

/**
 * Yeni teslim NEREDE gösterilir: pencere önde → yalnız uygulama içi baloncuk; arkada → yalnız
 * işletim sistemi köşe bildirimi. Aynı teslim asla iki yerde birden çıkmaz.
 */
export function routeNotices(
  fresh: readonly InboxItem[],
  foreground: boolean,
): { inApp: InboxItem[]; desktop: DesktopNotice[] } {
  return foreground ? { inApp: [...fresh], desktop: [] } : { inApp: [], desktop: desktopNoticesFor(fresh) };
}

/** Köşe bildiriminin tıklama anahtarı: tek bildirimde teslim kimliği, özette sabit. */
export const SUMMARY_TAG = "ozet";
export function desktopTag(n: DesktopNotice): string {
  return n.type === "single" ? `teslim:${n.item.id}` : SUMMARY_TAG;
}
export function deliveryIdFromTag(tag: string): string | null {
  return tag.startsWith("teslim:") ? tag.slice("teslim:".length) || null : null;
}

/**
 * Satırın gövde metni: sunucu metni çoğu türde yazarla başlar ("Ayşe · Müşteri · Sipariş …"); panel yazarı
 * zaman satırında ayrıca gösterdiği için baştaki "yazar · " düşer (aynı ad iki kez okunmasın).
 * Yazarla başlamayan metin aynen kalır. Köşe bildirimi metni değişmez (orada yazar satırı yok).
 */
export function bodyWithoutAuthor(body: string, authorName: string): string {
  const prefix = `${authorName} · `;
  return authorName && body.startsWith(prefix) ? body.slice(prefix.length) : body;
}

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Liste başlıkları: "Bugün" ve "Daha önce" (boş grup çizilmez). Sıra korunur. */
export function groupByDay(items: readonly InboxItem[], now: Date): Array<{ label: string; items: InboxItem[] }> {
  const today: InboxItem[] = [];
  const earlier: InboxItem[] = [];
  for (const it of items) (sameLocalDay(new Date(it.createdAt), now) ? today : earlier).push(it);
  return [
    { label: "Bugün", items: today },
    { label: "Daha önce", items: earlier },
  ].filter((g) => g.items.length > 0);
}

/** Tercih satırı kilitli mi: tercih izni yoksa hepsi, varsa yalnız zorunlu olanlar. */
export function preferenceLocked(canChange: boolean, item: PreferenceItem): boolean {
  return !canChange || item.required;
}

/** Tercih ekranı: konu başlıklarına göre (boş konu çizilmez, sıra katalog sırası). */
export function groupPreferences(
  topics: ReadonlyArray<{ key: string; label: string }>,
  items: readonly PreferenceItem[],
): Array<{ key: string; label: string; items: PreferenceItem[] }> {
  return topics
    .map((t) => ({ key: t.key, label: t.label, items: items.filter((i) => i.topic === t.key) }))
    .filter((g) => g.items.length > 0);
}
