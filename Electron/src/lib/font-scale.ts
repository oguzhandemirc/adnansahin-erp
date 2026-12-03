// Kişisel ekran yazı boyutu — kullanıcı tercihi (`AppPreferences.fontScale`).
//
// Uygulama: <html data-font-scale> → index.css kök font-size'ı yükseltir; rem tabanlı
// tüm tipografi ve boşluk orantılı büyür. Yoğunlukla (data-density) BİLEŞİK hesaplanır:
//   Rahat   16 → 17,5 → 19 px
//   Sıkışık 14 → 15,5 → 16,5 px
// Kural yalnız `@media screen` altında: baskı (window.print, .print-area) bugünkü
// boyutta kalır, kâğıda giden belge kullanıcının ekran tercihiyle büyümez.
//
// Varsayılan "normal" = bugünkü davranış: öznitelik yazılmaz, hiçbir kural devreye girmez.

import type { AppPreferences } from "@/types/preferences";

export type FontScalePref = NonNullable<AppPreferences["fontScale"]>;

export const DEFAULT_FONT_SCALE: FontScalePref = "normal";

export const FONT_SCALES: { key: FontScalePref; label: string; sample: string }[] = [
  { key: "normal", label: "Normal", sample: "text-sm" },
  { key: "large", label: "Büyük", sample: "text-base" },
  { key: "xlarge", label: "Çok büyük", sample: "text-lg" },
];

/** Bozuk/eksik değeri varsayılana düşürür (tercih blob'u gevşek doğrulanır). */
export function resolveFontScale(value: unknown): FontScalePref {
  return value === "large" || value === "xlarge" ? value : DEFAULT_FONT_SCALE;
}

/** Yazı boyutunu <html data-font-scale> ile işaretler; "normal"de özniteliği kaldırır. */
export function applyFontScale(value: unknown, root: HTMLElement = document.documentElement): void {
  const scale = resolveFontScale(value);
  if (scale === DEFAULT_FONT_SCALE) delete root.dataset.fontScale;
  else root.dataset.fontScale = scale;
}
