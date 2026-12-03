import { formatNumber } from "@/lib/format";
import type { MisallocatedRow, MisallocationCandidate, MisallocationMove } from "./misallocatedService";

/** Sunucunun `reason` alt sınırı (trim ≥ 10) — istemci AYNI sınırla Onayla'yı kapatır. */
export const REASON_MIN = 10;
/** Sunucunun `reason` üst sınırı. */
export const REASON_MAX = 500;
/** Tek istekte en çok taşıma (sunucu 1..200). */
export const MOVES_MAX = 200;

/**
 * Tek UYGULAMA isteğinde en çok sevkiyat — sunucu `CORRECTION_MAX_SHIPMENTS_PER_APPLY` aynası
 * (aşan istek 400 `TOO_MANY_SHIPMENTS`). Seçim bu sınırdan parçalanıp ardışık gönderilir.
 */
export const SHIPMENTS_PER_APPLY = 10;

/**
 * Taşıma listesini SEVKİYAT sınırından parçalar: bir sevkiyatın hamleleri asla iki parçaya
 * bölünmez, her parçada en çok `max` sevkiyat olur; sıra korunur. Sevkiyatı bilinmeyen
 * hamle (önizlemede yoksa) kendi sevkiyatıymış gibi ayrı sayılır — fail-safe, tavanı aşmaz.
 */
export function chunkMovesByShipment(
  moves: MisallocationMove[],
  shipmentOf: ReadonlyMap<string, string>,
  max: number = SHIPMENTS_PER_APPLY,
): MisallocationMove[][] {
  const groups = new Map<string, MisallocationMove[]>();
  for (const m of moves) {
    const sid = shipmentOf.get(m.allocationId) ?? `?${m.allocationId}`;
    const g = groups.get(sid);
    if (g) g.push(m);
    else groups.set(sid, [m]);
  }
  const chunks: MisallocationMove[][] = [];
  let cur: MisallocationMove[] = [];
  let n = 0;
  for (const g of groups.values()) {
    if (n === max) {
      chunks.push(cur);
      cur = [];
      n = 0;
    }
    cur.push(...g);
    n++;
  }
  if (cur.length > 0) chunks.push(cur);
  return chunks;
}

/** Listeyi tazelemeyi gerektiren hata kodları — satır bu arada değişti, ekrandaki bayat. */
export const STALE_CODES = new Set([
  "ALLOCATION_STALE",
  "TARGET_NOT_CANDIDATE",
  "ALLOCATION_ALREADY_CORRECT",
]);

export const metre = (n: number) => `${formatNumber(n, 2)} m`;

/** Kalem tanımı: "Kumaş · Renk · 180 cm" — rengi yoksa "Ham". */
export function lineLabel(row: Pick<MisallocatedRow, "itemName" | "colorName" | "width">): string {
  const parts = [row.itemName, row.colorName ?? "Ham"];
  if (row.width != null) parts.push(`${formatNumber(row.width, 1)} cm`);
  return parts.join(" · ");
}

/**
 * Satırın hedef kalemi: kullanıcının seçimi önce, yoksa sunucunun tek-aday önerisi.
 * Seçim aday kümesinde değilse YOK sayılır (fail-closed — bayat seçim sessizce gitmez).
 */
export function targetOf(row: MisallocatedRow, choice: string | undefined): MisallocationCandidate | null {
  const id = choice ?? row.suggestedOrderLineId;
  if (!id) return null;
  return row.candidates.find((c) => c.orderLineId === id) ?? null;
}

/** Seçili satırlardan taşıma listesi; hedefi olmayan satır listeye GİRMEZ. */
export function buildMoves(
  rows: MisallocatedRow[],
  selected: ReadonlySet<string>,
  choices: Readonly<Record<string, string>>,
): MisallocationMove[] {
  const moves: MisallocationMove[] = [];
  // Seçili-satır süzmesi (EL-16): sunucu listesini daraltmaz, toplu işlemin hedefini kurar.
  for (const row of rows) {
    if (!selected.has(row.allocationId)) continue;
    const t = targetOf(row, choices[row.allocationId]);
    if (t) moves.push({ allocationId: row.allocationId, toOrderLineId: t.orderLineId });
  }
  return moves;
}

/** Hata gövdesindeki `details.code` (backend AppError sözleşmesi; `body.code` hep undefined). */
export function errorCode(error: unknown): string | null {
  const e = error as { response?: { data?: { details?: { code?: unknown } } } } | null | undefined;
  const code = e?.response?.data?.details?.code;
  return typeof code === "string" ? code : null;
}
