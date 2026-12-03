import { startOfDay } from "date-fns";
import { trCompare } from "@/lib/collate";
import type { OpenOrder } from "./types";

/**
 * Sevkiyat Kur sipariş tablosunun satır modeli + sıralama/süzme (saf).
 *
 * ⚠️ SÜZME İSTEMCİDE AMA YALAN ÜRETMEZ: uç `take: 300` keser ve sunucu
 * `deadline asc (nulls last)` sıralar — termini geçmiş siparişler kesilen
 * listenin EN BAŞINDADIR, yani "Termini geçmiş" süzgeci 300'den fazla geçmiş
 * sipariş olmadıkça eksik göstermez. Metin araması hâlâ sunucuda
 * (`ShipmentOrderSelect` §1).
 */
export interface OrderRow {
  id: string;
  orderNumber: string;
  orderDate: string | null;
  deadline: string | null;
  /** İlk kalemin kumaş · renk adı (bizdeki ad). */
  firstLine: string;
  lineCount: number;
  openMeters: number;
  overdue: boolean;
}

export type SortKey = "orderNumber" | "orderDate" | "deadline" | "lineCount" | "openMeters";
export type SortDir = "asc" | "desc";
export interface SortState {
  key: SortKey;
  dir: SortDir;
}

/** Varsayılan: oluşturma tarihi eski → yeni (FIFO). */
export const DEFAULT_SORT: SortState = { key: "orderDate", dir: "asc" };

export function toOrderRow(o: OpenOrder, now: Date = new Date()): OrderRow {
  const first = o.lines[0];
  const deadline = o.order.deadline ?? null;
  return {
    id: o.order.id,
    orderNumber: o.order.orderNumber,
    orderDate: o.order.orderDate ?? null,
    deadline,
    // Bizdeki ad — sevk kurma akışının geri kalanı (çuval/top listeleri) bizdeki
    // adı bastığından müşteri override'ı burada kullanılmaz.
    firstLine: first ? `${first.item.name}${first.color ? ` · ${first.color.name}` : ""}` : "—",
    lineCount: o.lines.length,
    openMeters: o.lines.reduce((s, l) => s + Math.max(0, Number(l.openQty)), 0),
    overdue: deadline != null && new Date(deadline).getTime() < startOfDay(now).getTime(),
  };
}

const time = (iso: string | null): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
};

/**
 * Boş değer (tarih yok) yöne bakmaksızın HEP sonda — "—" satırları öne taşmasın.
 * `pinned` (iş emri siparişleri — "Bu çuvallar için üretildi") her sıralamada EN ÜSTTE;
 * kendi içlerinde aynı sıralama. Boş küme = bugünkü sıra.
 */
export function sortOrderRows(rows: OrderRow[], s: SortState, pinned: ReadonlySet<string> = new Set()): OrderRow[] {
  const sign = s.dir === "asc" ? 1 : -1;
  const cmp = (a: OrderRow, b: OrderRow): number => {
    if (s.key === "orderNumber") return sign * trCompare(a.orderNumber, b.orderNumber);
    if (s.key === "lineCount") return sign * (a.lineCount - b.lineCount);
    if (s.key === "openMeters") return sign * (a.openMeters - b.openMeters);
    const ta = time(a[s.key]);
    const tb = time(b[s.key]);
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;
    if (tb == null) return -1;
    return sign * (ta - tb);
  };
  // Eşitlikte sipariş no ile kararlı ikinci anahtar.
  const pin = (r: OrderRow) => (pinned.has(r.id) ? 0 : 1);
  return [...rows].sort((a, b) => pin(a) - pin(b) || cmp(a, b) || trCompare(a.orderNumber, b.orderNumber));
}

/** Aynı sütuna tık: yön döner; yeni sütun: artan başlar. */
export function nextSort(cur: SortState, key: SortKey): SortState {
  return cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" };
}

/** Seçim kümesinde kimliği çevir (yeni küme döner — React durumu için). */
export function toggleInSet(prev: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
