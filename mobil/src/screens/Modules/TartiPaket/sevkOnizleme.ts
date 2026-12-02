// =============================================================================
// SEVKİYAT KUR — önizleme adımı ve sunucu yanıtı (saf; `sevkOnizleme.test.ts`).
// Türev sayıların otoritesi SUNUCU önizlemesidir (`POST /shipping/shipments/preview`);
// istemci yalnız eldeki çuval satırlarını tek geçişte toplar, hesap uydurmaz.
// =============================================================================

/**
 * Sunucunun kurulum reddi metni → tablette uygulanabilir Türkçe neden. `orderCoverage=block`
 * (409 `ORDER_COVERAGE`) masaüstündeki "Siparişsiz/fazla mal" kutusunu işaret eder; tablette
 * o kutu yok (2026-12-02) — çare siparişin işaretini kaldırmaktır (sevk siparişsiz gider).
 */
export function shipmentErrorText(message: string): string {
  const m = message.trim();
  const fixed = m.replace(/\s*Devam etmek için 'Siparişsiz\/fazla mal' kutusunu işaretleyin\.?/u, '');
  if (fixed !== m) return `${fixed} Siparişin işaretini kaldırırsanız sevk siparişsiz gider.`;
  return m || 'Sevkiyat kurulamadı.';
}
