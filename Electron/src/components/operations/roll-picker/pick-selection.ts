// Seçicilerin seçim durumu + toplamı (saf). Seçim id → NESNE haritasıdır: arama değişince
// liste yeniden gelir ve önceki seçilenler ekrandan çıkabilir; yalnız id tutulsaydı hem
// "Ekle (n)" ile verilen küme hem metre toplamı sessizce eksik kalırdı.
import type { PickedRoll } from "./pickable-rolls";

/** Seçicinin ekranda gösterdiği en çok satır; sunucudan bir fazlası istenir (kesilme anlaşılsın diye). */
export const PICKER_LIMIT = 100;

/** Sunucudan `PICKER_LIMIT + 1` satır istendi → fazlası geldiyse liste kesiktir. */
export function capPicked<T>(rows: T[], limit = PICKER_LIMIT): { rows: T[]; truncated: boolean } {
  return rows.length > limit ? { rows: rows.slice(0, limit), truncated: true } : { rows, truncated: false };
}

export function toggleInMap<T extends { id: string }>(map: ReadonlyMap<string, T>, item: T): Map<string, T> {
  const next = new Map(map);
  if (next.has(item.id)) next.delete(item.id);
  else next.set(item.id, item);
  return next;
}

/** Seçilen topların adedi ve metresi. */
export function pickedRollTotals(rolls: Iterable<Pick<PickedRoll, "qty">>): { count: number; meters: number } {
  let count = 0;
  let meters = 0;
  for (const r of rolls) {
    count += 1;
    meters += Number.isFinite(r.qty) ? r.qty : 0;
  }
  return { count, meters };
}
