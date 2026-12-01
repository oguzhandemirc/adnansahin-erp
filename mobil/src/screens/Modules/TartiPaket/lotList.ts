// =============================================================================
// Sevkiyat PARTİ LİSTESİ — arama, sıralama, özet kutuları, tartısız çuval satırı
// (saf; `lotList.test.ts`). Masaüstü emsalleri: `packingLotList.ts` (filterLots /
// sortLots), `PackingLotSummaryCards.tsx`. Liste cari başına TAMDIR (sunucu
// cursor'suz döner) → istemcide süzmek "kesilmiş diziyi süzme" tuzağına düşmez.
// =============================================================================
import type { OpenOrder, PackingGroupSummary, PackingLotCustomerSummary, UnweighedSackRow } from '../../../services/packing.service';
import { foldSearchText, foldedIncludes } from '../../../utils/searchFold';
import { fmtMeters } from './lotShip';
import { POOL_LOT } from './sevkGiris';

type ListLot = Pick<PackingGroupSummary, 'name' | 'code' | 'note' | 'createdAt' | 'sackCount'>;

export const LOT_SEARCH_PLACEHOLDER = 'Parti adı / kod / not ara…';

/** Ad, not ya da kodda geçen metin ("PRT-2609-0007" ya da yalnız "0007"); Türkçe katlamalı. */
export function filterLots<T extends ListLot>(rows: readonly T[], query: string): T[] {
  if (!foldSearchText(query)) return [...rows];
  return rows.filter((r) => foldedIncludes(r.name, query) || foldedIncludes(r.note, query) || foldedIncludes(r.code, query));
}

export type LotSortKey = 'newest' | 'name' | 'sackCount';

/** Küçük sıralama tuşunun sırası: her dokunuş bir sonrakine geçer. */
export const LOT_SORT_ORDER: readonly LotSortKey[] = ['newest', 'name', 'sackCount'];
export const LOT_SORT_LABEL: Record<LotSortKey, string> = { newest: 'En yeni', name: 'Ada göre', sackCount: 'Çuval sayısı' };

export function nextLotSort(cur: LotSortKey): LotSortKey {
  const i = LOT_SORT_ORDER.indexOf(cur);
  return LOT_SORT_ORDER[(i + 1) % LOT_SORT_ORDER.length];
}

// Ad sıralaması SAYI-DUYARLI: "P-2" < "P-10" (masaüstü `trCompare` ile aynı niyet).
const TR_COLLATOR = new Intl.Collator('tr', { numeric: true });
const ts = (iso: string | undefined) => (iso ? Date.parse(iso) : Number.NEGATIVE_INFINITY);

/** En yeni üstte · ada göre A→Z · çuval sayısı çoktan aza (eşitlikte en yeni üstte). */
export function sortLots<T extends ListLot>(rows: readonly T[], key: LotSortKey): T[] {
  const newest = (a: T, b: T) => ts(b.createdAt) - ts(a.createdAt);
  const cmp =
    key === 'name'
      ? (a: T, b: T) => TR_COLLATOR.compare(a.name, b.name)
      : key === 'sackCount'
        ? (a: T, b: T) => b.sackCount - a.sackCount || newest(a, b)
        : newest;
  return [...rows].sort(cmp);
}

// ── Özet kutuları ─────────────────────────────────────────────────────────────

export type SummaryBoxKey = 'open' | 'pending' | 'unweighed' | 'orders';

export interface SummaryBox {
  key: SummaryBoxKey;
  title: string;
  value: string;
  hint: string;
  /** Dokununca bir şey açılır mı (yalnız "Tartılmamış çuval", sayı > 0 iken). */
  tappable: boolean;
  /** Vurgulu renk (sayı > 0) mi, soluk mu. */
  active: boolean;
}

const qty = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

type BoxLot = Pick<PackingGroupSummary, 'sackCount' | 'totalQty' | 'weightKg'>;
type BoxOrder = Pick<OpenOrder, 'lines'>;

/**
 * Dört kutu — masaüstü `PackingLotSummaryCards` sayıları ve metinleri (dar ekrana göre kısa ipucu):
 * Açık parti · Bekleyen mal (havuz + açık partiler: metraj · kg) · Tartılmamış çuval · Açık sipariş.
 * Veri gelmediyse "…". "Açık sipariş" mobilde dokunulmaz (cariye süzülü sipariş ekranı yok).
 */
export function summaryBoxes(
  s: Pick<PackingLotCustomerSummary, 'ungrouped' | 'openLotCount' | 'unweighedSackCount'> | undefined,
  openLots: readonly BoxLot[] | undefined,
  orders: readonly BoxOrder[] | undefined,
): SummaryBox[] {
  const partideCuval = openLots?.reduce((a, l) => a + l.sackCount, 0) ?? 0;
  const bosParti = openLots?.filter((l) => l.sackCount === 0).length ?? 0;
  const ready = !!s && !!openLots;
  const bekleyenCuval = (s?.ungrouped.sackCount ?? 0) + partideCuval;
  const bekleyenM = (s?.ungrouped.totalQty ?? 0) + (openLots?.reduce((a, l) => a + (l.totalQty ?? 0), 0) ?? 0);
  const anyKg = s?.ungrouped.weightKg != null || (openLots ?? []).some((l) => l.weightKg != null);
  const bekleyenKg = (s?.ungrouped.weightKg ?? 0) + (openLots?.reduce((a, l) => a + (l.weightKg ?? 0), 0) ?? 0);
  const tartisiz = s?.unweighedSackCount;
  const openLines = (orders ?? []).flatMap((o) => o.lines).filter((l) => l.openQty > 0);
  const openQty = openLines.reduce((a, l) => a + l.openQty, 0);
  return [
    {
      key: 'open',
      title: 'Açık parti',
      value: s ? String(s.openLotCount) : '…',
      hint: openLots ? `${partideCuval} çuval partilerde${bosParti > 0 ? ` · ${bosParti} boş` : ''}` : '',
      tappable: false,
      active: (s?.openLotCount ?? 0) > 0,
    },
    {
      key: 'pending',
      title: 'Bekleyen mal',
      value: ready ? fmtMeters(bekleyenM) : '…',
      hint: ready ? `${bekleyenCuval} çuval · ${anyKg ? `${qty(bekleyenKg)} kg` : 'kg yok'}` : '',
      tappable: false,
      active: bekleyenCuval > 0,
    },
    {
      key: 'unweighed',
      title: 'Tartılmamış çuval',
      value: tartisiz == null ? '…' : String(tartisiz),
      hint: tartisiz == null ? '' : tartisiz > 0 ? 'dokun, listele' : 'hepsi tartılı',
      tappable: (tartisiz ?? 0) > 0,
      active: (tartisiz ?? 0) > 0,
    },
    {
      key: 'orders',
      title: 'Açık sipariş',
      value: orders ? fmtMeters(openQty) : '…',
      hint: !orders ? '' : openLines.length === 0 ? 'açık satır yok' : `${orders.length} sipariş · ${openLines.length} satır`,
      tappable: false,
      active: openLines.length > 0,
    },
  ];
}

// ── Tartılmamış çuval listesi ────────────────────────────────────────────────

/** Satır alt yazısı: "P-3 · 5 top · 187,5 m" (partisiz çuvalda "Havuz"). */
export function unweighedRowMeta(r: Pick<UnweighedSackRow, 'packingGroup' | 'rollCount' | 'swatchCount' | 'totalQty'>): string {
  const parts = [r.packingGroup?.name ?? 'Havuz', `${r.rollCount} top`];
  if (r.swatchCount > 0) parts.push(`${r.swatchCount} kartela`);
  if (r.rollCount > 0) parts.push(fmtMeters(r.totalQty));
  return parts.join(' · ');
}

/** Satıra dokununca açılacak Paketleme partisi: çuvalın partisi, partisizse havuz (`'none'`). */
export function unweighedRowLot(r: Pick<UnweighedSackRow, 'packingGroup'>): string {
  return r.packingGroup?.id ?? POOL_LOT;
}
