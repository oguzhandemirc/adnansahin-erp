// =============================================================================
// SEVKİYAT GİRİŞİ — cari → (parti) → Paketleme akışının saf kararları.
// Masaüstü emsali: `Electron/src/pages/Operations/SackContentEdit/SackEntryGate.tsx`
// (cari kapısı) + `PackingLotListView.tsx` (parti listesi). Ekran yalnız çizer;
// "nereye gidilir / satırda ne yazar" burada ve `sevkGiris.test.ts`te.
// =============================================================================
import type { MainStackParamList } from '../../../navigation/types';
import type { PackingGroupSummary, SackCustomerBucket, SackScanRow } from '../../../services/packing.service';
import { resolvePoolScan } from './resolvePoolScan';

/** Paketleme rota parametresindeki "partisiz havuz" değeri (masaüstü `UNGROUPED_FILTER_VALUE` ile aynı ham değer). */
export const POOL_LOT = 'none' as const;

type PaketlemeParams = MainStackParamList['Paketleme'];

/** Cari satırının alt yazısı: "N açık parti · N çuval · N top" (sunucu göndermediği sayı yazılmaz). */
export function customerRowSummary(b: Pick<SackCustomerBucket, 'sackCount' | 'rollCount' | 'openLotCount'>): string {
  const parts: string[] = [];
  if (b.openLotCount != null) parts.push(`${b.openLotCount} açık parti`);
  parts.push(`${b.sackCount} çuval`);
  if (b.rollCount != null) parts.push(`${b.rollCount} top`);
  return parts.join(' · ');
}

// ── Cari kapısı sıralaması — masaüstü `customerGateSort` başlıkları (sıralama SUNUCUDA) ──

/** `default` = sunucu varsayılanı (çuvalı olanlar üstte, sonra ad); sayılar çoktan aza, ad A→Z (masaüstü ilk tık). */
export const GATE_SORTS = [
  { key: 'default', short: 'Önerilen', label: 'Önerilen (çuvalı olanlar üstte)' },
  { key: 'name', short: 'Ad A→Z', label: 'Ada göre (A→Z)', sortBy: 'name', sortOrder: 'asc' },
  { key: 'name-desc', short: 'Ad Z→A', label: 'Ada göre (Z→A)', sortBy: 'name', sortOrder: 'desc' },
  { key: 'sack', short: 'Çuval', label: 'Çuval sayısı (çoktan aza)', sortBy: 'sackCount', sortOrder: 'desc' },
  { key: 'roll', short: 'Top', label: 'Top sayısı (çoktan aza)', sortBy: 'rollCount', sortOrder: 'desc' },
  { key: 'lot', short: 'Açık parti', label: 'Açık parti (çoktan aza)', sortBy: 'openLotCount', sortOrder: 'desc', lotOnly: true },
] as const;
export type GateSortKey = (typeof GATE_SORTS)[number]['key'];
type GateSortDef = (typeof GATE_SORTS)[number];

/** Seçenekler: "Açık parti" yalnız sevk partisi modunda (masaüstü sütunu da yalnız o modda). */
export function gateSortOptions(lotMode: boolean): readonly GateSortDef[] {
  return GATE_SORTS.filter((s) => !('lotOnly' in s) || lotMode);
}

/** Seçim → sorgu: `default` hiçbir şey göndermez (sunucu varsayılanı); bilinmeyen anahtar da öyle. */
export function gateSortParams(key: GateSortKey): { sortBy?: 'name' | 'openLotCount' | 'sackCount' | 'rollCount'; sortOrder?: 'asc' | 'desc' } {
  const s = GATE_SORTS.find((x) => x.key === key);
  return s && 'sortBy' in s ? { sortBy: s.sortBy, sortOrder: s.sortOrder } : {};
}

/** Masaüstü kapısının uyarı şeridi: İLK sayfanın `warnings[0]`i (sunucu göndermezse null). */
export function gateWarning(pages: readonly { warnings?: string[] }[] | undefined): string | null {
  const w = pages?.[0]?.warnings?.[0];
  return w && w.trim() ? w : null;
}

// ── Sabit "Müşterisiz çuvallar" girişi ────────────────────────────────────────
// Sunucu müşterisiz kovayı yalnız ilk sayfada, aramasızken VE çuval varken ekler; hiç
// müşterisiz çuval yokken operatör yeni müşterisiz çuval açamıyordu. Giriş artık listenin
// başında sabittir: sayı ayrı (aramasız, `withSacksOnly` bağımsız) ilk sayfa sorgusundan.

export const CUSTOMERLESS_ENTRY_TITLE = 'Müşterisiz çuvallar (genel stok)';

/** Sabit girişin alt yazısı: kova varsa sayısı, yoksa "çuval yok — yeni açılabilir"; sayı bilinmiyorsa (yükleniyor/hata) null. */
export function customerlessEntryMeta(
  items: readonly Pick<SackCustomerBucket, 'customerId' | 'sackCount' | 'rollCount'>[] | undefined,
): string | null {
  if (!items) return null;
  const b = items.find((x) => x.customerId === null);
  if (!b || b.sackCount === 0) return 'çuval yok — yeni açılabilir';
  return customerRowSummary({ sackCount: b.sackCount, rollCount: b.rollCount });
}

/** Cari listesinden sunucunun müşterisiz kovasını çıkarır (sabit giriş zaten başta; çift satır olmaz). */
export function withoutCustomerless<T extends Pick<SackCustomerBucket, 'customerId'>>(rows: readonly T[]): T[] {
  return rows.filter((r) => r.customerId !== null);
}

export type GateTarget =
  /** Müşterisiz kova → "Müşterisiz çuvallar" listesi (`filter[customerId]=none`, masaüstü kapısıyla aynı). */
  | { kind: 'customerless' }
  /** Sevk partisi modu → parti adımı. */
  | { kind: 'lots'; customerId: string; customerName: string }
  /** Parti modu kapalı → adım atlanır, doğrudan Paketleme (bugünkü davranış). */
  | { kind: 'packing'; params: PaketlemeParams };

/** Cari satırına dokunulunca nereye gidilir. */
export function gateTarget(b: Pick<SackCustomerBucket, 'customerId' | 'name'>, lotMode: boolean): GateTarget {
  if (b.customerId === null) return { kind: 'customerless' };
  if (lotMode) return { kind: 'lots', customerId: b.customerId, customerName: b.name };
  return { kind: 'packing', params: { customerId: b.customerId } };
}

/** Parti adımındaki satır → Paketleme parametresi (`POOL_LOT` = partisiz havuz). */
export function lotRowParams(customerId: string, lot: string | typeof POOL_LOT): PaketlemeParams {
  return { customerId, packingGroupId: lot };
}

/** Parti satırının başlığı: ad, kod addan farklıysa yanında ("P-3 · PRT-2611-0007"). */
export function lotTitle(lot: Pick<PackingGroupSummary, 'name' | 'code'>): string {
  return lot.code && lot.code !== lot.name ? `${lot.name} · ${lot.code}` : lot.name;
}

const oneDecimal = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
/** Gün.Ay — masaüstü parti listesinin "Tarih" sütunu (cihaz saatiyle, fabrika İstanbul'da). */
const dayMonth = (iso: string): string | null => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * Parti satırının alt yazısı — masaüstü `PackingLotListView` sütunları (Çuval · Metraj ·
 * Kg · Tarih) tek satırda: "3 çuval · 12 top · 450 m · 65,6 kg · 28.11". Tartı yoksa kg,
 * tarih yoksa (eski backend) tarih yazılmaz. Not ayrı satırda (`lotNoteLine`).
 */
export function lotRowMeta(lot: Pick<PackingGroupSummary, 'sackCount' | 'rollCount' | 'totalQty' | 'weightKg' | 'createdAt'>): string {
  const parts = [`${lot.sackCount} çuval`, `${lot.rollCount} top`, `${oneDecimal(lot.totalQty ?? 0)} m`];
  if (lot.weightKg != null) parts.push(`${oneDecimal(lot.weightKg)} kg`);
  const date = lot.createdAt ? dayMonth(lot.createdAt) : null;
  if (date) parts.push(date);
  return parts.join(' · ');
}

/** Parti notu satırı (boş/boşluksa null — satır çizilmez). Tek satır, ekranda kırpılır. */
export function lotNoteLine(lot: Pick<PackingGroupSummary, 'note'>): string | null {
  const n = lot.note?.replace(/\s+/g, ' ').trim();
  return n ? n : null;
}

/** Havuz satırının alt yazısı: "N çuval · N top · N m · N kg" (tartı yoksa kg yazılmaz). */
export function poolRowMeta(u: { sackCount: number; rollCount: number; totalQty: number; weightKg: number | null }): string {
  const parts = [`${u.sackCount} çuval`, `${u.rollCount} top`, `${oneDecimal(u.totalQty ?? 0)} m`];
  if (u.weightKg != null) parts.push(`${oneDecimal(u.weightKg)} kg`);
  return parts.join(' · ');
}

/** Açık partiler en yeni üstte (masaüstü varsayılanı); tarihsiz (eski backend) sona. Liste cari başına TAMDIR (cursor yok). */
export function sortLotsNewestFirst<T extends Pick<PackingGroupSummary, 'createdAt'>>(lots: readonly T[]): T[] {
  const t = (x: T) => (x.createdAt ? Date.parse(x.createdAt) : Number.NEGATIVE_INFINITY);
  return [...lots].sort((a, b) => t(b) - t(a));
}

// ── Okut → cariye atla ────────────────────────────────────────────────────────

export type EntryScanResult =
  | { kind: 'customer'; params: PaketlemeParams; customerName: string; sackNo: string }
  /** Müşterisiz depo çuvalı → müşterisiz çuval çalışma alanı (`MusterisizCuval`). */
  | { kind: 'customerless'; sackId: string; sackNo: string }
  | { kind: 'error'; title: string; message: string };

export interface EntryScanDeps {
  /** Koda göre DEPODAKİ (POOL) çuvallar — `packingService.findPoolSacks`. */
  findPoolSacks: (code: string) => Promise<SackScanRow[]>;
  /** Top barkodu → bulunduğu çuval/sevkiyat — `packingService.locateRoll`. */
  locateRoll: (code: string) => Promise<{
    sack: { id: string; sackNo: string } | null;
    shipment: { shipmentNo: string } | null;
  }>;
  /** Sunucu seri tablosundan "bu bir çuval kodu mu" (`useScanClassifier`). */
  isSackKind: (code: string) => boolean;
}

function toCustomer(sack: SackScanRow): EntryScanResult {
  if (!sack.customer) return { kind: 'customerless', sackId: sack.id, sackNo: sack.sackNo };
  return {
    kind: 'customer',
    customerName: sack.customer.name,
    sackNo: sack.sackNo,
    params: { customerId: sack.customer.id, packingGroupId: sack.packingGroup?.id ?? POOL_LOT },
  };
}

/**
 * Okutulan kodu cariye çevirir. Sıra `resolvePoolScan` ile AYNI: önce depoda çuval
 * olarak ARANIR (elle kodlu çuval da bulunur), sonra sınıflandırmaya bakılır;
 * çuval değilse TOP sayılır ve topun çuvalı üzerinden cari bulunur.
 */
export async function resolveEntryScan(raw: string, deps: EntryScanDeps): Promise<EntryScanResult> {
  const code = raw.trim();
  if (!code) return { kind: 'error', title: 'Boş okutma', message: 'Kod okunamadı, tekrar okutun.' };

  const rows = await deps.findPoolSacks(code);
  const karar = resolvePoolScan(code, rows, deps.isSackKind);
  if (karar.action === 'select-sack') {
    const sack = rows.find((r) => r.id === karar.sack.id);
    if (sack) return toCustomer(sack);
  }
  if (karar.action === 'sack-not-in-pool') {
    return { kind: 'error', title: 'Çuval depoda değil', message: `${code} depodaki çuvallar arasında yok (sevk edilmiş olabilir).` };
  }

  // Top barkodu: topun çuvalı → o çuvalın carisi.
  let roll: Awaited<ReturnType<EntryScanDeps['locateRoll']>>;
  try {
    roll = await deps.locateRoll(code);
  } catch (e) {
    return { kind: 'error', title: 'Kod tanınmadı', message: (e as Error).message || `${code} bulunamadı.` };
  }
  if (roll.shipment) {
    return { kind: 'error', title: 'Top sevkiyatta', message: `${code} ${roll.shipment.shipmentNo} sevkiyatında.` };
  }
  if (!roll.sack) {
    return { kind: 'error', title: 'Top çuvalda değil', message: `${code} henüz bir çuvala girmemiş.` };
  }
  const sackRows = await deps.findPoolSacks(roll.sack.sackNo);
  const sack = sackRows.find((r) => r.id === roll.sack!.id);
  if (!sack) {
    return { kind: 'error', title: 'Çuval depoda değil', message: `${roll.sack.sackNo} depodaki çuvallar arasında yok.` };
  }
  return toCustomer(sack);
}
