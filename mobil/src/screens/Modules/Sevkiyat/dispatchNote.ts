// =============================================================================
// Sevkiyat DETAYINDA "İrsaliye açıklaması" (saf; `dispatchNote.test.ts`).
// Masaüstü emsali: `Electron/src/pages/Operations/Shipments/DispatchNoteEditor.tsx`.
//  - Sevkiyata KAYITLI serbest not (annotation): sürüm doğurmaz, irsaliye basılırken canlı
//    çözülür; durum kilidi yok (sevk edildikten sonra da düzenlenir). Boş = temizle (null).
//  - Uç: GET|POST /shipping/shipments/:id/dispatch-note (`shipping.routes.ts` 774/775).
//  - Yazma yetkisi sunucunun `WRITE` kümesi (çuval adedi beyanıyla aynı küme, tek kaynak);
//    yetkisiz kayıtlı açıklamayı GÖRÜR, boşsa hiçbir şey çizilmez (masaüstü fallback'i).
// =============================================================================
import { MANUAL_SACK_COUNT_WRITE_PERMISSIONS } from './manualSackCount';

/** Sunucu şeması `dispatchNoteSchema` ile aynı tavan (masaüstü textarea `maxLength`). */
export const DISPATCH_NOTE_MAX = 500;

export type DispatchNoteMode = 'hidden' | 'readonly' | 'editable';

export function dispatchNoteMode(input: { has: (code: string) => boolean; saved: string | null }): DispatchNoteMode {
  if (MANUAL_SACK_COUNT_WRITE_PERMISSIONS.some((p) => input.has(p))) return 'editable';
  return input.saved?.trim() ? 'readonly' : 'hidden';
}

/** Metin → gönderilecek değer (boş → null) + Kaydet açılır mı (kayıtlıdan farklı). */
export function dispatchNoteDraft(text: string, saved: string | null): { value: string | null; dirty: boolean } {
  const value = text.trim() || null;
  return { value, dirty: (value ?? '') !== (saved ?? '').trim() };
}

export function dispatchNoteSavedText(value: string | null): string {
  return value ? 'İrsaliye açıklaması kaydedildi.' : 'İrsaliye açıklaması kaldırıldı.';
}
