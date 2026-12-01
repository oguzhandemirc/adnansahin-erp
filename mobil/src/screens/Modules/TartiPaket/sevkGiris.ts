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

export type GateTarget =
  /** Müşterisiz kova — tablette carisiz çuval çalışma alanı yok. */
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

/** Açık partiler en yeni üstte (masaüstü varsayılanı); tarihsiz (eski backend) sona. Liste cari başına TAMDIR (cursor yok). */
export function sortLotsNewestFirst<T extends Pick<PackingGroupSummary, 'createdAt'>>(lots: readonly T[]): T[] {
  const t = (x: T) => (x.createdAt ? Date.parse(x.createdAt) : Number.NEGATIVE_INFINITY);
  return [...lots].sort((a, b) => t(b) - t(a));
}

// ── Okut → cariye atla ────────────────────────────────────────────────────────

export type EntryScanResult =
  | { kind: 'customer'; params: PaketlemeParams; customerName: string; sackNo: string }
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
  if (!sack.customer) {
    return {
      kind: 'error',
      title: 'Müşterisiz çuval',
      message: `${sack.sackNo} bir cariye bağlı değil — Sevk Çıkışı’ndan sevkiyata ekleyin.`,
    };
  }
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
