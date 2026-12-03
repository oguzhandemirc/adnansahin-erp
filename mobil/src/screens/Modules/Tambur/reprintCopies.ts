// =============================================================================
// TEKRAR BAS ADEDİ — KULLANICI TERCİHİ (2026-12-03 saha isteği)
// =============================================================================
// "Bu işten çıkanlar" satırındaki mavi yazıcı tuşuna BASILI TUTUNCA operatör
// tekrar basma adedini AYARLAR; o andan sonra o KULLANICININ her kısa "tekrar
// bas" dokunuşu bu adedi basar. Örnek: sistem 2 basıyor, etiket yırtıldı →
// operatör 1 girer, sonraki her tekrar basışta 1 etiket çıkar (israf önlenir).
//
// ⚠️ KULLANICIYA ÖZEL ve HESAPTA: tercih `GET/PUT /auth/preferences` blob'unda
// `tambur.reprintCopies` alanında durur — tablet değişse de kalır, aynı
// istasyondaki başka kullanıcıyı etkilemez. Uç BLOB'UN TAMAMINI değiştirir ve
// AYNI blob'u Electron paneli de kullanır → yazarken diğer HER alan korunur
// (`withReprintCopiesPref`).
//
// ⚠️ AYAR YOKSA = BUGÜNKÜ DAVRANIŞ: `copies` parametresi hiç gönderilmez,
// backend sistem ayarını (`labelCopies`, varsayılan 2) basar. MOR kes+bas
// düğmesi bu tercihi HİÇ okumaz.
//
// ⚠️ TAVAN 5 UYDURMA DEĞİL: backend fabrika akışının kopya kıskacı 1..5
// (`label.service.ts clampRollCopies`; sistem ayarı Zod'u da 1..5). Tablet daha
// büyüğünü kabul etseydi sunucu SESSİZCE 5'e kırpardı.
// =============================================================================

export const REPRINT_COPIES_MIN = 1;
export const REPRINT_COPIES_MAX = 5;
/** Backend `DEFAULT_LABEL_COPIES` aynası — bayrak yüklenemezse. */
export const REPRINT_COPIES_FALLBACK = 2;

export type PreferenceBlob = Record<string, unknown>;
export type CopiesCheck = { ok: true; copies: number } | { ok: false; reason: string };

function isValidCopies(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= REPRINT_COPIES_MIN &&
    v <= REPRINT_COPIES_MAX
  );
}

/** Sistem ayarı (`labelCopies`) — tavanlara kıstırılmış; bozuksa yedek 2. */
export function systemReprintCopies(labelCopies: number | null | undefined): number {
  if (typeof labelCopies !== 'number' || !Number.isFinite(labelCopies)) {
    return REPRINT_COPIES_FALLBACK;
  }
  const n = Math.floor(labelCopies);
  if (n < REPRINT_COPIES_MIN) return REPRINT_COPIES_FALLBACK;
  return Math.min(n, REPRINT_COPIES_MAX);
}

/** Kullanıcının kayıtlı tekrar basma adedi; yoksa/bozuksa null (= sistem ayarı). */
export function readReprintCopiesPref(blob: PreferenceBlob | null | undefined): number | null {
  const tambur = blob?.tambur;
  if (!tambur || typeof tambur !== 'object' || Array.isArray(tambur)) return null;
  const v = (tambur as Record<string, unknown>).reprintCopies;
  return isValidCopies(v) ? v : null;
}

/**
 * Tercihi blob'a yazar; DİĞER her alan (Electron tema/accent, mobil modül sırası,
 * `tambur` altındaki başka anahtarlar) olduğu gibi kalır. `null` = tercihi kaldır
 * (sistem ayarına dön).
 */
export function withReprintCopiesPref(
  blob: PreferenceBlob | null | undefined,
  copies: number | null,
): PreferenceBlob {
  const base = blob ?? {};
  const prevTambur =
    base.tambur && typeof base.tambur === 'object' && !Array.isArray(base.tambur)
      ? (base.tambur as Record<string, unknown>)
      : {};
  const tambur: Record<string, unknown> = { ...prevTambur };
  if (copies == null) delete tambur.reprintCopies;
  else tambur.reprintCopies = copies;
  return { ...base, tambur };
}

/**
 * Kısa dokunuşun basacağı adet + kaynağı. `copies` yalnız kullanıcı tercihi
 * varken doludur; sistem kaynağında `undefined` döner ki istek parametresiz
 * gitsin (backend bugünkü gibi sistem ayarını uygular).
 */
export function effectiveReprintCopies(
  pref: number | null,
  labelCopies: number | null | undefined,
): { shown: number; copies: number | undefined; source: 'user' | 'system' } {
  if (pref != null) return { shown: pref, copies: pref, source: 'user' };
  return { shown: systemReprintCopies(labelCopies), copies: undefined, source: 'system' };
}

/** Klavyeden gelen metni yalnız rakama indirger (en çok 2 hane). */
export function sanitizeCopiesText(text: string): string {
  return text.replace(/[^0-9]/g, '').slice(0, 2);
}

/** Girişi doğrular — geçersizde "Kaydet" pasif olur ve `reason` gösterilir. */
export function checkCopiesInput(text: string): CopiesCheck {
  const t = text.trim();
  if (t === '') return { ok: false, reason: 'Adet yazın' };
  if (!/^\d+$/.test(t)) return { ok: false, reason: 'Yalnız tam sayı yazın' };
  const n = parseInt(t, 10);
  if (n < REPRINT_COPIES_MIN) return { ok: false, reason: `En az ${REPRINT_COPIES_MIN} adet` };
  if (n > REPRINT_COPIES_MAX) return { ok: false, reason: `En çok ${REPRINT_COPIES_MAX} adet` };
  return { ok: true, copies: n };
}

/** −/+ adımı: geçersiz metinde `fallback`tan başlar, sonuç tavanlara kıstırılır. */
export function stepCopies(text: string, delta: number, fallback: number): string {
  const t = text.trim();
  const base = /^\d+$/.test(t) ? parseInt(t, 10) : fallback;
  const next = Math.max(REPRINT_COPIES_MIN, Math.min(REPRINT_COPIES_MAX, base + delta));
  return String(next);
}
