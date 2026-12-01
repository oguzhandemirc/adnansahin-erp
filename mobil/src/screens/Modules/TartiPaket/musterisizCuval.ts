// =============================================================================
// MÜŞTERİSİZ ÇUVAL çalışma alanı (saf) — parti içi görünümün müşterisiz karşılığı. Paketleme'nin
// veri ucu `/pool/sacks` cari UUID'i ister (zod uuid); backend'e dokunmadan tek çuval
// `GET /sacks/:id/contents` ile okunur, top `POST /sacks/:id/scan` ile eklenir (sunucu müşteri
// şartı koymaz, yalnız sevkiyattaki çuvalı reddeder), yeni çuval `POST /sacks` müşterisiz açılır.
// =============================================================================
import type { PoolSackRoll, SackDetail } from '../../../services/packing.service';
import { fmtKg, fmtMeters } from './lotShip';

/** Prisma Decimal JSON'da metin gelebilir → sayı (geçersiz/boş = null). */
export function toNum(v: number | string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** İçerik topu → ortak top satırı (`SackRollLine`/`rollLineParts`; kod kullanılmaz). */
export function detailRolls(d: Pick<SackDetail, 'rolls'>): (PoolSackRoll & { qualityGrade: string | null })[] {
  return d.rolls.map((r) => ({
    id: r.id,
    barcode: r.barcode,
    width: toNum(r.width),
    currentQty: toNum(r.currentQty) ?? 0,
    item: { code: '', name: r.item.name },
    color: r.color ? { code: '', name: r.color.name, hex: r.color.hex } : null,
    qualityGrade: r.qualityGrade,
  }));
}

/** Başlık özeti: "5 top · 2 kartela · 187,5 m · 65,6 kg" (tartı yoksa "tartılmadı"). */
export function detailSummary(d: Pick<SackDetail, 'rolls' | 'swatches' | 'weightKg'>): string {
  const m = d.rolls.reduce((a, r) => a + (toNum(r.currentQty) ?? 0), 0);
  const parts = [`${d.rolls.length} top`];
  if (d.swatches.length > 0) parts.push(`${d.swatches.length} kartela`);
  parts.push(fmtMeters(Math.round(m * 100) / 100));
  const kg = toNum(d.weightKg);
  parts.push(kg != null ? fmtKg(kg) : 'tartılmadı');
  return parts.join(' · ');
}

export type CustomerlessState =
  /** Depoda + müşterisiz → okut / tart / etiket / cari ata. */
  | { kind: 'open' }
  /** Bu arada cari atandı → çalışma alanı o carinin Paketleme'si. */
  | { kind: 'customer'; customerId: string; customerName: string }
  /** Sevkiyata atanmış → içerik değişmez (sunucu 409); salt okunur + sevkiyata git. */
  | { kind: 'shipped'; shipmentId: string; shipmentNo: string };

export function customerlessState(d: Pick<SackDetail, 'customer' | 'shipment'>): CustomerlessState {
  if (d.shipment) return { kind: 'shipped', shipmentId: d.shipment.id, shipmentNo: d.shipment.shipmentNo };
  if (d.customer) return { kind: 'customer', customerId: d.customer.id, customerName: d.customer.name };
  return { kind: 'open' };
}

/** Alt menü tuşları (≤ 5): yalnız açık (depoda + müşterisiz) çuvalda yazma tuşları; etiket her durumda. */
export function customerlessBarKeys(s: CustomerlessState): string[] {
  if (s.kind === 'open') return ['okut', 'tart', 'etiket', 'cari'];
  if (s.kind === 'customer') return ['paketleme', 'etiket'];
  return ['sevkiyat', 'etiket'];
}

/** Müşterisiz liste alt menüsü: seçim yokken "Yeni Çuval" de durur (≤ 5 tuş). */
export function customerlessListKeys(selecting: boolean, base: readonly string[]): string[] {
  return selecting ? [...base] : [base[0], 'yeni-cuval', ...base.slice(1)];
}
