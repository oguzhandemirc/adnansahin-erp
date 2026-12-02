// =============================================================================
// ALFABE ŞERİDİ — Sevkiyat girişindeki cari listesinin sağ kenar hızlı kaydırması
// (rehber uygulamaları kalıbı). Ekran yalnız çizer ve kaydırır; "ad hangi harfte,
// harf listede nerede başlar, parmak hangi harfin üstünde, şerit çizilir mi" burada.
//
// Sıra SUNUCUDADIR (`sortBy=name` → `customers.name COLLATE public.tr_sort`, ICU
// Türkçe, büyük/küçük harf duyarsız). Bu modül yeniden SIRALAMAZ; yalnız her harfin
// listede İLK göründüğü indeksi bulur.
// =============================================================================
import { upperTr } from '../../../utils/trCase';

/** Harf dışı başlangıçların (rakam, noktalama) tek kovası. */
export const OTHER_LETTER = '#';

/**
 * Şerit sırası: `#` (ICU'da rakam/noktalama harflerden önce gelir) + Türk alfabesi.
 * Q, W, X Türk alfabesinde yok ama yabancı firma adı ("WORLD …") onlarla başlayabilir;
 * `#`e atılırsa şerit listenin BAŞINA götürürdü — harmanlamadaki yerlerinde durur.
 */
export const ALPHABET: readonly string[] = [
  OTHER_LETTER,
  'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'Ğ', 'H', 'I', 'İ', 'J', 'K', 'L', 'M', 'N',
  'O', 'Ö', 'P', 'Q', 'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'W', 'X', 'Y', 'Z',
];

const ORDER = new Map(ALPHABET.map((l, i) => [l, i] as const));

/** Şapkalı / yabancı aksanlı büyük harflerin taban harfi (ICU Türkçe harmanlamayla aynı kovada). */
const ACCENT_BASE: Readonly<Record<string, string>> = {
  Â: 'A', Á: 'A', À: 'A', Ä: 'A', Ã: 'A', Å: 'A',
  Ê: 'E', É: 'E', È: 'E', Ë: 'E',
  Î: 'İ', Í: 'İ', Ì: 'İ', Ï: 'İ',
  Ô: 'O', Ó: 'O', Ò: 'O', Õ: 'O',
  Û: 'U', Ú: 'U', Ù: 'U',
};

/** Adın şerit harfi: ilk karakterin Türkçe büyük harfi; alfabede yoksa `#`. */
export function initialLetter(name: string | null | undefined): string {
  const first = Array.from((name ?? '').trim())[0];
  if (!first) return OTHER_LETTER;
  const up = upperTr(first);
  const base = ACCENT_BASE[up] ?? up;
  return ORDER.has(base) ? base : OTHER_LETTER;
}

export interface AlphaSection {
  letter: string;
  /** Harfin listede İLK göründüğü satır indeksi. */
  index: number;
}

/** Sıralı adlar → listede karşılığı OLAN harfler, şerit (alfabe) sırasında. */
export function alphaSections(names: readonly string[]): AlphaSection[] {
  const seen = new Map<string, number>();
  names.forEach((n, i) => {
    const l = initialLetter(n);
    if (!seen.has(l)) seen.set(l, i);
  });
  return Array.from(seen, ([letter, index]) => ({ letter, index })).sort(
    (a, b) => (ORDER.get(a.letter) ?? 0) - (ORDER.get(b.letter) ?? 0),
  );
}

export interface StripLayout {
  /** Bir harf hücresinin yüksekliği (dp). */
  cell: number;
  /** Harf sütununun şerit içindeki üst boşluğu (az harfte dikey ortalama). */
  top: number;
}

/** Şerit yüksekliği + harf adedi → hücre boyu ve ortalama boşluğu (sığmazsa hücre küçülür). */
export function stripLayout(stripHeight: number, count: number, maxCell: number): StripLayout {
  if (count <= 0 || stripHeight <= 0) return { cell: maxCell, top: 0 };
  const cell = Math.min(maxCell, stripHeight / count);
  return { cell, top: Math.max(0, (stripHeight - cell * count) / 2) };
}

/** Parmağın şerit içindeki y'si → harf indeksi; sütun dışı (üst/alt) en yakın uca kenetlenir. */
export function letterAtOffset(y: number, layout: StripLayout, count: number): number {
  if (count <= 0) return -1;
  const raw = Math.floor((y - layout.top) / layout.cell);
  if (!Number.isFinite(raw)) return 0;
  return Math.min(count - 1, Math.max(0, raw));
}

/** Liste geometrisi: içerik kabının üst iç boşluğu ve sabit satır adımı (yükseklik + ara). */
export interface ListGeometry {
  pad: number;
  stride: number;
}

/** `index`. satırın içerikteki üst kenarı (`getItemLayout`): üst boşluk + ölçülen başlık + satırlar. */
export function rowOffset(index: number, headerH: number, g: ListGeometry): number {
  return g.pad + headerH + g.stride * index;
}

/** Şeritle atlamada kaydırma ofseti: satırın üstünde üst boşluk kadar pay kalır (arama kutusu altında kırpılmaz). */
export function jumpOffset(index: number, headerH: number, g: ListGeometry): number {
  return Math.max(0, rowOffset(index, headerH, g) - g.pad);
}

/** Şeridin güvendiği tam liste tavanı: bunun üstünde şerit yok, sonsuz kaydırma. */
export const ALPHA_STRIP_MAX = 500;

export type AlphaStripMode =
  /** Şerit çizilir (tam liste yüklü). */
  | 'strip'
  /** Sayfalar arka arkaya çekiliyor; yer ayrılır, şerit henüz yok. */
  | 'loading'
  /** Şerit yok (arama · 500 üstü · tek harf). */
  | 'off';

/** Ekran açılınca sayfalar arka arkaya çekilsin mi: aramasız, sonraki sayfa var ve tavan aşılmadı. */
export function wantsFullList(p: { searching: boolean; count: number; hasMore: boolean }): boolean {
  return !p.searching && p.hasMore && p.count < ALPHA_STRIP_MAX;
}

export function alphaStripMode(p: { searching: boolean; count: number; hasMore: boolean; sectionCount: number }): AlphaStripMode {
  if (p.searching) return 'off';
  if (p.count > ALPHA_STRIP_MAX || (p.hasMore && p.count >= ALPHA_STRIP_MAX)) return 'off';
  if (p.hasMore) return 'loading';
  return p.sectionCount >= 2 ? 'strip' : 'off';
}
