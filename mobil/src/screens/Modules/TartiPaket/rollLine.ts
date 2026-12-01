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
  /** İkinci satır: kod + (varsa) kalite — "T241126F0142 · A1" (masaüstü "Kalite" kolonu). */
  second: string;
}

/**
 * `quality`: topun kalite kodu (`Roll.qualityGrade`). `/pool/sacks` göndermez; çuval açılınca
 * `GET /sacks/:id/contents`ten gelir — gelene kadar (ya da boşsa) ikinci satır yalnız koddur.
 */
export function rollLineParts(
  r: Pick<PoolSackRoll, 'barcode' | 'width' | 'currentQty' | 'item' | 'color'>,
  quality?: string | null,
): RollLineParts {
  const title = r.color ? `${r.item.name} · ${r.color.name}` : r.item.name;
  const measure = [`${num(r.currentQty, 2)}m`, r.width != null ? `${num(r.width, 1)}cm` : null].filter(Boolean).join(' · ');
  const code = r.barcode ?? '—';
  const q = quality?.trim();
  return { title, measure, code, second: q ? `${code} · ${q}` : code };
}
