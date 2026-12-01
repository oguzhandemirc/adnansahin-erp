// =============================================================================
// "TÜM ÇUVALLAR" — masaüstü `SacksListView` + `sack-filter-defs.ts` ikizinin saf kuralları.
// Süzme, sıralama ve sayfalama SUNUCUDA (`GET /shipping/sack-search`); burada yalnız
// süzgeç durumu → sorgu parametresi, etkin süzgeç çipleri ve satır → hedef kararı.
// Parametre adları masaüstü FilterBar'ın URL'ye yazdığıyla AYNI (`filter[<key>]`,
// sayı aralığı `filter[widthMin|widthMax]`, tarih `dateField/dateFrom/dateTo` çıplak).
// =============================================================================
import type { MainStackParamList, SevkKurSack } from '../../../navigation/types';
import { POOL_LOT } from './sevkGiris';

export type SackScope = 'POOL' | 'PLANNED' | 'DISPATCHED' | 'ALL';
/** Masaüstü `scopeLabels` aynası. Kapsam seçilmezse sunucu POOL+PLANNED döner. */
export const SCOPE_LABELS: Record<SackScope, string> = {
  POOL: 'Depoda (sevk edilmemiş)',
  PLANNED: 'Planlı Sevkiyat',
  DISPATCHED: 'Sevk Edilmiş',
  ALL: 'Tümü',
};

/** "Müşterisiz (genel stok)" ve "İzsiz" sentinelleri (masaüstü `CUSTOMERLESS_FILTER_VALUE` / `UNTAGGED_FILTER_VALUE`). */
export const CUSTOMERLESS = 'none' as const;
export const UNTAGGED = 'none' as const;

export type TriState = 'true' | 'false' | null;
export interface PickedRef {
  id: string;
  label: string;
}
export type DateField = 'createdAt' | 'weighedAt';

export interface SackFilters {
  scope: SackScope | null;
  items: PickedRef[];
  colors: PickedRef[];
  /** Kalite KODU taşır (uuid değil) — sunucu kanonikleştirir. */
  grades: PickedRef[];
  /** VEYA semantiği; `UNTAGGED` = izsiz. */
  tags: PickedRef[];
  widthMin: number | null;
  widthMax: number | null;
  weighed: TriState;
  empty: TriState;
  hasNote: TriState;
  date: { field: DateField; from: Date; to: Date } | null;
}

export const EMPTY_FILTERS: SackFilters = {
  scope: null,
  items: [],
  colors: [],
  grades: [],
  tags: [],
  widthMin: null,
  widthMax: null,
  weighed: null,
  empty: null,
  hasNote: null,
  date: null,
};

/** Masaüstündeki sıralanabilir sütunlar (sunucu allowlist'i `SACK_SORTABLE`): Tarih · Çuval No · Ambalaj No · Kg · Not. */
export const SACK_SORTS = [
  { key: 'new', label: 'En yeni', sortBy: 'createdAt', sortOrder: 'desc' },
  { key: 'old', label: 'En eski', sortBy: 'createdAt', sortOrder: 'asc' },
  { key: 'no-asc', label: 'Çuval no (A→Z)', sortBy: 'sackNo', sortOrder: 'asc' },
  { key: 'no-desc', label: 'Çuval no (Z→A)', sortBy: 'sackNo', sortOrder: 'desc' },
  { key: 'pkg', label: 'Ambalaj no', sortBy: 'packageNo', sortOrder: 'asc' },
  { key: 'kg-desc', label: 'Kg (çoktan aza)', sortBy: 'weightKg', sortOrder: 'desc' },
  { key: 'kg-asc', label: 'Kg (azdan çoğa)', sortBy: 'weightKg', sortOrder: 'asc' },
  { key: 'note', label: 'Not', sortBy: 'notes', sortOrder: 'asc' },
] as const;
export type SackSortKey = (typeof SACK_SORTS)[number]['key'];

const TRI_LABELS = {
  weighed: { true: 'Tartıldı', false: 'Tartılmadı' },
  empty: { true: 'Boş', false: 'Dolu' },
  hasNote: { true: 'Notu olanlar', false: 'Notu olmayanlar' },
} as const;
export const TRI_TITLES = { weighed: 'Tartı', empty: 'İçerik', hasNote: 'Not' } as const;
export const triLabel = (k: keyof typeof TRI_LABELS, v: 'true' | 'false'): string => TRI_LABELS[k][v];

const csv = (refs: PickedRef[]) => refs.map((r) => r.id).join(',');
const dm = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;

export interface SackQueryInput {
  filters: SackFilters;
  /** Ekranın kilitli carisi (ör. müşterisiz kovası `CUSTOMERLESS`); null = tüm cariler. */
  customerId: string | null;
  search: string;
  sort: SackSortKey;
  cursor?: string | null;
  limit: number;
  /** İlk sayfada toplam adet iste (`withTotal=true` → `pagination.totalEstimate`; masaüstü `useDataTable` gibi). */
  withTotal?: boolean;
}

/** Süzgeç durumu → `GET /shipping/sack-search` sorgusu. Boş alan GÖNDERİLMEZ (sunucu varsayılanı geçerli kalır). */
export function buildSackSearchQuery(i: SackQueryInput): URLSearchParams {
  const q = new URLSearchParams();
  const f = i.filters;
  const set = (k: string, v: string | null | undefined) => {
    if (v) q.set(`filter[${k}]`, v);
  };
  set('scope', f.scope);
  set('customerId', i.customerId);
  set('itemId', csv(f.items));
  set('colorId', csv(f.colors));
  set('qualityGrade', csv(f.grades));
  set('tagId', csv(f.tags));
  if (f.widthMin != null) set('widthMin', String(f.widthMin));
  if (f.widthMax != null) set('widthMax', String(f.widthMax));
  set('weighed', f.weighed);
  set('empty', f.empty);
  set('hasNote', f.hasNote);
  if (f.date) {
    q.set('dateField', f.date.field);
    q.set('dateFrom', f.date.from.toISOString());
    q.set('dateTo', f.date.to.toISOString());
  }
  if (i.search.trim()) q.set('search', i.search.trim());
  const s = SACK_SORTS.find((x) => x.key === i.sort) ?? SACK_SORTS[0];
  q.set('sortBy', s.sortBy);
  q.set('sortOrder', s.sortOrder);
  q.set('limit', String(i.limit));
  if (i.cursor) q.set('cursor', i.cursor);
  if (i.withTotal) q.set('withTotal', 'true');
  return q;
}

/**
 * Liste üstündeki toplam satırı. Sunucu yalnız ADET verir (`totalEstimate`, masaüstü tablo
 * altbilgisi de yalnız adet basar); metraj/kg toplamı uçta yok → uydurulmaz. Adet gelmediyse null.
 */
export function sackTotalText(totalEstimate: number | undefined | null): string | null {
  if (totalEstimate == null || !Number.isFinite(totalEstimate)) return null;
  return `${totalEstimate.toLocaleString('tr-TR')} çuval`;
}

export type ChipKey =
  | 'scope'
  | 'width'
  | 'weighed'
  | 'empty'
  | 'hasNote'
  | 'date'
  | `items:${string}`
  | `colors:${string}`
  | `grades:${string}`
  | `tags:${string}`;
export interface FilterChip {
  key: ChipKey;
  label: string;
}

const MULTI = [
  ['items', 'Kumaş'],
  ['colors', 'Renk'],
  ['grades', 'Kalite'],
  ['tags', 'İz'],
] as const;

function widthLabel(min: number | null, max: number | null): string {
  if (min != null && max != null) return `En ${min}–${max} cm`;
  return min != null ? `En ≥ ${min} cm` : `En ≤ ${max} cm`;
}

/** Etkin süzgeçlerin çipleri — her çip tek dokunuşla kalkar (`removeChip`). Çoklu seçimde her değer ayrı çip. */
export function filterChips(f: SackFilters): FilterChip[] {
  const out: FilterChip[] = [];
  if (f.scope) out.push({ key: 'scope', label: SCOPE_LABELS[f.scope] });
  for (const [k, title] of MULTI) for (const r of f[k]) out.push({ key: `${k}:${r.id}`, label: `${title}: ${r.label}` });
  if (f.widthMin != null || f.widthMax != null) out.push({ key: 'width', label: widthLabel(f.widthMin, f.widthMax) });
  for (const k of ['weighed', 'empty', 'hasNote'] as const) {
    const v = f[k];
    if (v) out.push({ key: k, label: triLabel(k, v) });
  }
  if (f.date) {
    const lead = f.date.field === 'weighedAt' ? 'Tartı' : 'Tarih';
    out.push({ key: 'date', label: `${lead} ${dm(f.date.from)}–${dm(f.date.to)}` });
  }
  return out;
}

/** "Filtre (n)" sayısı = çip sayısı (ekranda görünenle aynı). */
export const activeFilterCount = (f: SackFilters): number => filterChips(f).length;

export function removeChip(f: SackFilters, key: ChipKey): SackFilters {
  const [head, id] = key.split(':') as [string, string | undefined];
  if (id !== undefined && (head === 'items' || head === 'colors' || head === 'grades' || head === 'tags')) {
    return { ...f, [head]: f[head].filter((r) => r.id !== id) };
  }
  switch (head) {
    case 'scope':
      return { ...f, scope: null };
    case 'width':
      return { ...f, widthMin: null, widthMax: null };
    case 'weighed':
    case 'empty':
    case 'hasNote':
      return { ...f, [head]: null };
    case 'date':
      return { ...f, date: null };
    default:
      return f;
  }
}

/** Sayı kutusu → süzgeç değeri: boş/geçersiz/negatif = null (filtre yok). */
export function parseWidth(raw: string): number | null {
  const t = raw.replace(',', '.').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ── Satır ─────────────────────────────────────────────────────────────────────

export interface SackSearchRowLite {
  id: string;
  sackNo: string;
  customer: { id: string; name: string } | null;
  packingGroup: { id: string; name: string } | null;
  shipment: { id: string; shipmentNo: string; status?: string } | null;
}

export type SackRowTarget =
  /** Depodaki carili çuval → carisi + partisi içindeki Paketleme (okutma atlamasıyla aynı parametre). */
  | { kind: 'packing'; params: MainStackParamList['Paketleme'] }
  /** Sevkiyattaki çuval → sevkiyat detayı (masaüstü: salt-okunur detay). */
  | { kind: 'shipment'; shipmentId: string; shipmentNo: string }
  /**
   * Depodaki müşterisiz çuval — tablette carisiz Paketleme yok (`/pool/sacks` cari UUID'i ister);
   * ekran "Cariyi değiştir" sayfasını açar (masaüstü `ReassignCustomerDialog`), atanınca satır Paketleme'ye gider.
   */
  | { kind: 'customerless'; sackId: string; sackNo: string };

export function sackRowTarget(s: SackSearchRowLite): SackRowTarget {
  if (s.shipment) return { kind: 'shipment', shipmentId: s.shipment.id, shipmentNo: s.shipment.shipmentNo };
  if (!s.customer) return { kind: 'customerless', sackId: s.id, sackNo: s.sackNo };
  return { kind: 'packing', params: { customerId: s.customer.id, packingGroupId: s.packingGroup?.id ?? POOL_LOT } };
}

// ── Seçim + toplu işlem (masaüstü `SacksListView` `enableSelection` + `SackBulkActions`) ──

/** Yalnız DEPODAKİ (sevkiyata atanmamış) çuval seçilebilir — planlı/sevk edilmiş satırda kutu yok. */
export const isSelectableRow = (s: Pick<SackSearchRowLite, 'shipment'>): boolean => s.shipment === null;

/**
 * Alt menü tuşları (en çok 5). Seçim yokken Okut · Filtre · Sırala; seçim varken toplu işlemler
 * Okut · [Partiye Al — yalnız sevk partisi modunda] · İşlemler (Dağıt/Sil/İz) · Sevk Et.
 */
export function searchBarKeys(p: { selecting: boolean; lotMode: boolean }): string[] {
  if (!p.selecting) return ['okut', 'filtre', 'sirala'];
  return ['okut', ...(p.lotMode ? ['partiye-al'] : []), 'islemler', 'sevk'];
}

/** Liste satırı → Sevkiyat Kur çuvalı (masaüstü `ShipmentDialogSack`: not = 80 karakter önizleme). */
export function toKurSacks(
  rows: readonly (SackSearchRowLite & { weightKg: number | null; notePreview?: string | null; branch?: { id: string; name: string } | null })[],
): SevkKurSack[] {
  return rows.map((s) => ({
    id: s.id,
    sackNo: s.sackNo,
    weightKg: s.weightKg,
    notes: s.notePreview ?? null,
    branch: s.branch ? { id: s.branch.id, name: s.branch.name } : null,
    customer: s.customer,
  }));
}

/** Satırın ikinci yazısı: cari (yoksa "Müşterisiz") · parti/sevkiyat. */
export function sackRowWhere(s: SackSearchRowLite): string {
  const who = s.customer?.name ?? 'Müşterisiz';
  if (s.shipment) return `${who} · ${s.shipment.shipmentNo}`;
  return s.packingGroup ? `${who} · ${s.packingGroup.name}` : who;
}
