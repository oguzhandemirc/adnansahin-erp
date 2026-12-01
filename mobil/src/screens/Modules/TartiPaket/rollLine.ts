// =============================================================================
// Çuval içindeki TOP satırının metni (saf; kullanıcı kararı 2026-12-01):
// 1. satır (büyük, koyu) = ne olduğu + uzunluk + EN: "PIRILTI KREP · 55-BEYAZ · 40m · 330cm"
//   — ad kısmı kırpılabilir (`title`), ölçü kısmı (`measure`) HER ZAMAN görünür.
// 2. satır (küçük, soluk) = top kodu.
// En = `Roll.width` (cm, KK1'de ölçülür; `GET /shipping/pool/sacks` → rolls[].width). Yoksa yazılmaz.
// =============================================================================
import type { PoolSackRoll } from '../../../services/packing.service';

const num = (n: number, digits: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: digits });

export interface RollLineParts {
  /** Kumaş adı · renk — tek satırda kırpılabilir. */
  title: string;
  /** "40m · 330cm" — kırpılmaz. */
  measure: string;
  /** Top kodu (ikinci satır). */
  code: string;
}

export function rollLineParts(r: Pick<PoolSackRoll, 'barcode' | 'width' | 'currentQty' | 'item' | 'color'>): RollLineParts {
  const title = r.color ? `${r.item.name} · ${r.color.name}` : r.item.name;
  const measure = [`${num(r.currentQty, 2)}m`, r.width != null ? `${num(r.width, 1)}cm` : null].filter(Boolean).join(' · ');
  return { title, measure, code: r.barcode ?? '—' };
}
