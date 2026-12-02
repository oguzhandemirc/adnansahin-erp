// =============================================================================
// Sevkiyat PARTİ LİSTESİ — arama + üst özet sütunları (saf; `lotList.test.ts`).
// Masaüstü emsali: `packingLotList.ts` (filterLots). Sıra SABİT: en yeni üstte
// (`sortLotsNewestFirst`, kullanıcı kararı 2026-12-02: sıralama tuşu yok). Liste cari
// başına TAMDIR (sunucu cursor'suz döner) → istemcide süzmek "kesilmiş diziyi süzme"
// tuzağına düşmez.
// =============================================================================
import type { OpenOrder, PackingGroupSummary, PackingLotCustomerSummary } from '../../../services/packing.service';
import { foldSearchText, foldedIncludes } from '../../../utils/searchFold';

type ListLot = Pick<PackingGroupSummary, 'name' | 'code' | 'note'>;

export const LOT_SEARCH_PLACEHOLDER = 'Parti adı / kod / not ara…';

/** Ad, not ya da kodda geçen metin ("PRT-2609-0007" ya da yalnız "0007"); Türkçe katlamalı. */
export function filterLots<T extends ListLot>(rows: readonly T[], query: string): T[] {
  if (!foldSearchText(query)) return [...rows];
  return rows.filter((r) => foldedIncludes(r.name, query) || foldedIncludes(r.note, query) || foldedIncludes(r.code, query));
}

/** Parti arama kutusu bu sayıdan itibaren çizilir (az partide kutu kalabalıktır). */
export const LOT_SEARCH_MIN = 6;

/** Arama kutusu: 6+ açık partide; yazılmış bir arama varken (parti sayısı düşse de) kutu kaybolmaz. */
export function showLotSearch(lotCount: number, query: string): boolean {
  return lotCount >= LOT_SEARCH_MIN || query.trim().length > 0;
}

// ── Üst özet: tek sırada en çok 4 sütun (etiket + sayı) ──────────────────────

export type SummaryColumnKey = 'lots' | 'sacks' | 'orders' | 'lines';

export interface SummaryColumn {
  key: SummaryColumnKey;
  label: string;
  /** Sayı; veri gelmediyse "…". */
  value: string;
}

type ColLot = Pick<PackingGroupSummary, 'sackCount'>;
type ColOrder = Pick<OpenOrder, 'lines'>;

/**
 * Parti ekranının üst özeti (2026-12-02 kullanıcı kararı; metraj/kg ve tartısız çuval YOK):
 * Açık parti · Çuval (bekleyen: havuz + açık partiler) · Sipariş (açık) · Kalem (açık satır).
 * "Kalem" yalnız sipariş sayısından FARKLIYSA çizilir. Sayılar sunucu yanıtlarından
 * (`packing-groups/summary`, `packing-groups`, `open-orders`); gelmeyen sayı "…".
 */
export function lotSummaryColumns(
  s: Pick<PackingLotCustomerSummary, 'ungrouped' | 'openLotCount'> | undefined,
  openLots: readonly ColLot[] | undefined,
  orders: readonly ColOrder[] | undefined,
): SummaryColumn[] {
  const sacks = s && openLots ? String(s.ungrouped.sackCount + openLots.reduce((a, l) => a + l.sackCount, 0)) : '…';
  const cols: SummaryColumn[] = [
    { key: 'lots', label: 'Açık parti', value: s ? String(s.openLotCount) : '…' },
    { key: 'sacks', label: 'Çuval', value: sacks },
    { key: 'orders', label: 'Sipariş', value: orders ? String(orders.length) : '…' },
  ];
  if (orders) {
    const lineCount = orders.reduce((a, o) => a + o.lines.filter((l) => l.openQty > 0).length, 0);
    if (lineCount !== orders.length) cols.push({ key: 'lines', label: 'Kalem', value: String(lineCount) });
  }
  return cols;
}
