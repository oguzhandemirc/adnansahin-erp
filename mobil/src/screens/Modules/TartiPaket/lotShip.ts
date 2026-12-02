// =============================================================================
// Parti görünümü: çuval SEÇİMİ + kısmi sevk + satır metni (saf; `lotShip.test.ts`).
// Masaüstü emsali: `SacksListView` (depodaki çuval seçilir), `SackBulkActions`
// ("Sevk Et (n)" = seçimin yalnız DOLU çuvalları; boş çuval seçilebilir ama sevke
// girmez). Tablet parti görünümündeki her çuval depodadır (`/pool/sacks` =
// shipmentId NULL) → hepsi seçilebilir. Seçimsiz tuş AKTİF çuvalı gönderir
// (2026-12-02 kullanıcı kararı; masaüstündeki "Hepsini Sevk Et" tablette yok).
// =============================================================================
import type { PoolSack } from '../../../services/packing.service';
import { readySacks } from './sevkKur';

type ShipSack = Pick<PoolSack, 'id' | 'rollCount' | 'swatchCount' | 'weightKg'> & Partial<Pick<PoolSack, 'sackNo'>>;

/** Metraj biçimi — masaüstü `fmtQty` ile aynı (en çok 1 ondalık): "187,5 m". */
export const fmtMeters = (m: number): string => `${m.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} m`;
/** Kg biçimi (en çok 1 ondalık): "65,6 kg". */
export const fmtKg = (kg: number): string => `${kg.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} kg`;

/** Listede artık olmayan (sevk edilmiş / silinmiş / başka partiye geçmiş) çuvalları seçimden düşürür. */
export function pruneSelection(selected: ReadonlySet<string>, sacks: readonly Pick<PoolSack, 'id'>[]): Set<string> {
  const ids = new Set(sacks.map((s) => s.id));
  return new Set([...selected].filter((id) => ids.has(id)));
}

/** "Tümünü seç" — görünen partinin bütün çuvalları (boşlar da; sevke yine girmez). */
export function selectAllIds(sacks: readonly Pick<PoolSack, 'id'>[]): Set<string> {
  return new Set(sacks.map((s) => s.id));
}

/**
 * Özet şeridinin 1. satırının dar ekran tavanı (karakter). 411 dp telefonda 14 sp
 * kalın yazıyla bu kadarı kırpılmadan sığar; en uzun gerçekçi metin (3 haneli çuval,
 * 4 haneli top, 5 haneli metraj, 4 haneli kg) bunun altında kalmalı (`lotShip.test.ts`).
 */
export const STRIP_PRIMARY_MAX = 46;

export interface StripLines {
  /** 1. satır sol metni — sayılar (seçim varken seçimin toplamı); asla kırpılmaz. */
  primary: string;
  /** Kartela sayısı (parti toplamından, seçimden BAĞIMSIZ); yoksa null. */
  kartela: string | null;
}

/**
 * Parti içi özet şeridinin metni (saha 2026-12-01: seçim satırı belirince liste ~68 dp
 * kayıyor, operatör yanlış satıra basıyordu → seçim AYNI satırı kullanır). Seçim yokken
 * parti toplamı "53 çuval · 290 top · 10.356,1 m · 3.264,4 kg"; seçim varken AYNI satır
 * seçimin toplamına döner "3 seçili · 612,4 m · 172 kg". Yerleşim `lotStripLayout`ta.
 */
export function lotStripLines(
  t: Pick<LotTotalsLike, 'sackCount' | 'rollCount' | 'swatchCount' | 'totalQty' | 'totalKg'>,
  sel: Pick<LotTotalsLike, 'sackCount' | 'totalQty' | 'totalKg'> | null,
): StripLines {
  const kg = (v: number | null) => (v != null ? fmtKg(v) : 'tartılmadı');
  const kartela = t.swatchCount > 0 ? `${t.swatchCount} kartela` : null;
  if (sel && sel.sackCount > 0) {
    return { primary: `${sel.sackCount} seçili · ${fmtMeters(sel.totalQty)} · ${kg(sel.totalKg)}`, kartela };
  }
  return { primary: `${t.sackCount} çuval · ${t.rollCount} top · ${fmtMeters(t.totalQty)} · ${kg(t.totalKg)}`, kartela };
}

// ── Şerit yerleşimi (2026-12-02 kullanıcı kararı: olabildiğince TEK satır) ──────
// Genişlik ölçüsü "birim" = 14 sp kalın bir karakter (~8 dp); 411 dp telefonda şeridin iç
// genişliği `STRIP_PRIMARY_MAX` birimdir. Ekler (kartela, yurtdışı rozeti) 1. satıra
// sığıyorsa toplamların yanında, sığmıyorsa 2. satırdadır.

/** Yön rozeti metni — YALNIZ yurtdışında çizilir (yurtiçi rozeti yok). */
export const EXPORT_BADGE_TEXT = 'Yurtdışı · tartı zorunlu';
/** Rozetin birim genişliği: 12 sp metin (~0,8 birim/karakter) + kilit simgesi + iç boşluk. */
const BADGE_UNITS = Math.ceil(EXPORT_BADGE_TEXT.length * 0.8) + 4;
/** Kartela metni 12 sp (~0,8 birim/karakter). */
const kartelaUnits = (s: string) => Math.ceil(s.length * 0.8);
/** Ekler arası boşluk (birim). */
const GAP_UNITS = 1;
/** Seçim bağlantıları "Temizle" + "Tümünü seç" (14 sp kalın + iç boşluk), birim. */
export const STRIP_LINKS_UNITS = 21;
/** Seçim metninin inebileceği en küçük yazı ölçeği (`adjustsFontSizeToFit`). */
export const STRIP_MIN_FONT_SCALE = 0.7;

/** 1. satırın yüksekliği (dp) — seçim bağlantılarının dokunma hedefi (hitSlop ile ≥ 48). */
export const STRIP_ROW1_H = 44;
/** 2. satırın yüksekliği (dp). */
export const STRIP_ROW2_H = 28;
/** Şerit çerçevesi (üst + alt, dp). */
const STRIP_BORDER = 2;

export interface StripLayout {
  rows: 1 | 2;
  kartelaRow: 1 | 2 | null;
  badgeRow: 1 | 2 | null;
  /** Şeridin SABİT yüksekliği (dp) — seçimden BAĞIMSIZ. */
  height: number;
}

/**
 * Şerit yerleşimi + yüksekliği. Girdi bilerek SEÇİMSİZ toplam satırıdır (`lotStripLines(t, null)`):
 * çuval seçmek/bırakmak satır sayısını ve yüksekliği DEĞİŞTİREMEZ (liste kaymaz). Seçim varken
 * 1. satırın sağını "Temizle · Tümünü seç" alır, 1. satırdaki ekler o sürede gizlenir.
 */
export function lotStripLayout(totalsPrimary: string, extras: { kartela: string | null; exportBadge: boolean }): StripLayout {
  let used = totalsPrimary.length;
  const place = (units: number): 1 | 2 => {
    if (used + GAP_UNITS + units <= STRIP_PRIMARY_MAX) {
      used += GAP_UNITS + units;
      return 1;
    }
    return 2;
  };
  const kartelaRow = extras.kartela ? place(kartelaUnits(extras.kartela)) : null;
  const badgeRow = extras.exportBadge ? place(BADGE_UNITS) : null;
  const rows: 1 | 2 = kartelaRow === 2 || badgeRow === 2 ? 2 : 1;
  return { rows, kartelaRow, badgeRow, height: STRIP_BORDER + STRIP_ROW1_H + (rows === 2 ? STRIP_ROW2_H : 0) };
}

/** Yön rozeti yalnız yurtdışında (yurtiçi / yön henüz yok / okunuyor → rozet yok). */
export function exportBadgeShown(destination: 'DOMESTIC' | 'EXPORT' | null | undefined): boolean {
  return destination === 'EXPORT';
}

/**
 * Şeridin tamamı (ekran yalnız çizer): metin seçime göre, yerleşim ve YÜKSEKLİK her zaman
 * seçimsiz toplamdan — çuval seçmek/bırakmak şeridi büyütüp küçültemez.
 */
export function lotStripModel(
  t: Pick<LotTotalsLike, 'sackCount' | 'rollCount' | 'swatchCount' | 'totalQty' | 'totalKg'>,
  sel: Pick<LotTotalsLike, 'sackCount' | 'totalQty' | 'totalKg'> | null,
  destination: 'DOMESTIC' | 'EXPORT' | null | undefined,
): { lines: StripLines; layout: StripLayout } {
  const totals = lotStripLines(t, null);
  const lines = sel && sel.sackCount > 0 ? lotStripLines(t, sel) : totals;
  const layout = lotStripLayout(totals.primary, { kartela: totals.kartela, exportBadge: exportBadgeShown(destination) });
  return { lines, layout };
}

interface LotTotalsLike {
  sackCount: number;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
  totalKg: number | null;
}

export interface LotShipPlan {
  /** `selected` = seçimin dolu çuvalları; `active` = seçim yokken aktif (son okutulan) çuval. */
  mode: 'selected' | 'active';
  label: string;
  disabled: boolean;
  /** Alt menünün üstündeki uyarı satırı (null = yok). */
  hint: string | null;
  /** `SevkKur` rotasına giden küme — HER ZAMAN yalnız dolu çuvallar. */
  sackIds: string[];
}

/**
 * Alt menüdeki sevk tuşu. Seçim varsa "Sevk Et (n)" = seçili DOLU çuvallar (boşlar
 * sevke girmez, kaç tane olduğu ipucunda); seçim yoksa AKTİF (son okutulan) çuval
 * doluysa yalnız o: "Sevk Et · CV…0004" (2026-12-02: birden çok dolu çuvalda yanlışlıkla
 * hepsi gitmesin; hepsi için işaretle → "Tümünü seç"). Gönderilecek yoksa pasif + neden.
 */
export function lotShipPlan(sacks: readonly ShipSack[], selected: ReadonlySet<string>, activeId: string | null = null): LotShipPlan {
  const picked = sacks.filter((s) => selected.has(s.id));
  if (picked.length > 0) {
    const dolu = readySacks(picked);
    const bos = picked.length - dolu.length;
    if (dolu.length === 0) {
      return { mode: 'selected', label: 'Sevk Et', disabled: true, hint: 'Boş çuval sevk edilemez — önce içine top okutun.', sackIds: [] };
    }
    return {
      mode: 'selected',
      label: `Sevk Et (${dolu.length})`,
      disabled: false,
      hint: bos > 0 ? `${bos} boş çuval sevke girmez.` : null,
      sackIds: dolu.map((s) => s.id),
    };
  }
  return activeShipPlan(sacks, activeId);
}

/** Seçimsiz tuş: yalnız aktif çuval (dolu ise). Boş/aktif yoksa pasif; partinin tamamına DÜŞMEZ. */
function activeShipPlan(sacks: readonly ShipSack[], activeId: string | null): LotShipPlan {
  const off = (hint: string): LotShipPlan => ({ mode: 'active', label: 'Sevk Et', disabled: true, hint, sackIds: [] });
  if (readySacks(sacks).length === 0) return off('Dolu çuval yok — sevk için çuvala top okutun.');
  const active = activeId ? sacks.find((s) => s.id === activeId) : undefined;
  if (!active) return off('Sevk edilecek çuvalları işaretleyin.');
  if (!canShipSingle(active)) return off('Aktif çuval boş — top okutun ya da sevk edilecekleri işaretleyin.');
  return { mode: 'active', label: active.sackNo ? `Sevk Et · ${active.sackNo}` : 'Sevk Et', disabled: false, hint: null, sackIds: [active.id] };
}

/** ⋮ menüsündeki tek çuval "Sevk Et" — yalnız dolu çuvalda çizilir (boş çuval sevkiyata girmez). */
export function canShipSingle(s: Pick<PoolSack, 'rollCount' | 'swatchCount'>): boolean {
  return s.rollCount + s.swatchCount > 0;
}

type RowSack = Pick<PoolSack, 'rollCount' | 'swatchCount' | 'totalQty' | 'weightKg'>;

/** Çuval satırının kg'sız baş kısmı: "5 top · 2 kartela · 187,5 m" (kg ayrı renkle çizilir). */
export function sackRowMetaLead(s: RowSack): string {
  const parts = [`${s.rollCount} top`];
  if (s.swatchCount > 0) parts.push(`${s.swatchCount} kartela`);
  if (s.rollCount > 0) parts.push(fmtMeters(s.totalQty));
  return parts.join(' · ');
}

/** Çuval satırının kg kısmı: "65,6 kg" ya da "tartılmadı". */
export function sackRowKgText(kg: number | null): string {
  return kg != null ? fmtKg(kg) : 'tartılmadı';
}

/** Satırın tam metni (erişilebilirlik etiketi + test): "5 top · 187,5 m · 65,6 kg". */
export function sackRowMetaText(s: RowSack): string {
  return `${sackRowMetaLead(s)} · ${sackRowKgText(s.weightKg)}`;
}
