// =============================================================================
// SEVK BAŞARI SAYFASI — saf kararlar (`sevkBasari.test.ts`). Sevk başarıyla dönünce küçük
// bildirim yerine tam ekran "alındı" sayfası (2026-12-02). Sayfa kendiliğinden kapanır; ama
// sunucu uyarısı varsa okunmalıdır (düzeltme çağrısı) ve irsaliye istenmişse operatör
// yazıcıyla uğraşıyordur — o iki durumda kendiliğinden kapanma YOK.
// =============================================================================
import type { PreviewTotals } from './sevkOnizleme';

/** "Tamam"a basılmazsa dönüş süresi. */
export const SUCCESS_AUTO_CLOSE_MS = 4000;

/** Canlandırma zamanları (ms) — toplam ~900: daire yaylanır, tik içinden çıkar, yazı belirir. */
export const SUCCESS_ANIM = { circleMs: 420, checkDelayMs: 260, checkMs: 360, textDelayMs: 480, textMs: 380 } as const;

export interface ShipmentSuccess {
  id: string;
  shipmentNo: string;
  /** false = sevk onayı açık, PLANNED kaldı. */
  dispatched: boolean;
  warnings: string[];
  /** Önizlemede gösterilen toplam (sunucu önizlemesi) — özet satırı buradan. */
  totals: PreviewTotals;
}

const fmt1 = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

/** Başlık + numara + tek satır özet ("1 çuval · 4 top · 432 m"). */
export function successView(r: ShipmentSuccess): { title: string; number: string; summary: string } {
  return {
    title: r.dispatched ? 'Sevk edildi' : 'Sevkiyat kuruldu — onay bekliyor',
    number: r.shipmentNo,
    summary: `${r.totals.sackCount} çuval · ${r.totals.rollCount} top · ${fmt1(r.totals.meters)} m`,
  };
}

/** Kendiliğinden kapanma süresi; `null` = kapanmaz (uyarı okunacak ya da irsaliye istendi). */
export function autoCloseMs(i: { warningCount: number; printTouched: boolean }): number | null {
  if (i.warningCount > 0 || i.printTouched) return null;
  return SUCCESS_AUTO_CLOSE_MS;
}
