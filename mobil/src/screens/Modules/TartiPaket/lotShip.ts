// =============================================================================
// Parti görünümü: çuval SEÇİMİ + kısmi sevk + satır metni (saf; `lotShip.test.ts`).
// Masaüstü emsali: `SacksListView` (depodaki çuval seçilir), `SackBulkActions`
// ("Sevk Et (n)" = seçimin yalnız DOLU çuvalları; boş çuval seçilebilir ama sevke
// girmez), `PackingLotHeader` ("Hepsini Sevk Et (N)"). Tablet parti görünümündeki
// her çuval depodadır (`/pool/sacks` = shipmentId NULL) → hepsi seçilebilir.
// =============================================================================
import type { PoolSack } from '../../../services/packing.service';
import { readySacks } from './sevkKur';

type ShipSack = Pick<PoolSack, 'id' | 'rollCount' | 'swatchCount' | 'weightKg'>;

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
  /** 1. satır — sayılar; asla kırpılmaz (kartela 2. satıra düşer). */
  primary: string;
  /** 2. satırın sol metni (kartela sayısı) — seçim varken ya da kartela yokken null. */
  secondary: string | null;
}

/**
 * Parti içi özet şeridi — İKİ SABİT SATIR (saha 2026-12-01: seçim satırı belirince
 * liste ~68 dp kayıyor, operatör yanlış satıra basıyordu). Seçim yokken parti toplamı
 * "53 çuval · 290 top · 10.356,1 m · 3.264,4 kg"; seçim varken AYNI satır seçimin
 * toplamına döner "3 seçili · 612,4 m · 172 kg". Kutunun yüksekliği iki durumda aynı.
 */
export function lotStripLines(
  t: Pick<LotTotalsLike, 'sackCount' | 'rollCount' | 'swatchCount' | 'totalQty' | 'totalKg'>,
  sel: Pick<LotTotalsLike, 'sackCount' | 'totalQty' | 'totalKg'> | null,
): StripLines {
  const kg = (v: number | null) => (v != null ? fmtKg(v) : 'tartılmadı');
  if (sel && sel.sackCount > 0) {
    return { primary: `${sel.sackCount} seçili · ${fmtMeters(sel.totalQty)} · ${kg(sel.totalKg)}`, secondary: null };
  }
  return {
    primary: `${t.sackCount} çuval · ${t.rollCount} top · ${fmtMeters(t.totalQty)} · ${kg(t.totalKg)}`,
    secondary: t.swatchCount > 0 ? `${t.swatchCount} kartela` : null,
  };
}

interface LotTotalsLike {
  sackCount: number;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
  totalKg: number | null;
}

export interface LotShipPlan {
  /** `selected` = seçimin dolu çuvalları; `all` = partinin tüm dolu çuvalları. */
  mode: 'selected' | 'all';
  label: string;
  disabled: boolean;
  /** Alt menünün üstündeki uyarı satırı (null = yok). */
  hint: string | null;
  /** `SevkKur` rotasına giden küme — HER ZAMAN yalnız dolu çuvallar. */
  sackIds: string[];
}

/**
 * Alt menüdeki sevk tuşu. Seçim varsa "Sevk Et (n)" = seçili DOLU çuvallar (boşlar
 * sevke girmez, kaç tane olduğu ipucunda); seçim yoksa "Hepsini Sevk Et (N)" =
 * partinin tüm dolu çuvalları (bugünkü davranış). Dolu çuval yoksa pasif + neden.
 */
export function lotShipPlan(sacks: readonly ShipSack[], selected: ReadonlySet<string>): LotShipPlan {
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
  const ready = readySacks(sacks);
  if (ready.length === 0) {
    return { mode: 'all', label: 'Sevk Et', disabled: true, hint: 'Dolu çuval yok — sevk için çuvala top okutun.', sackIds: [] };
  }
  return { mode: 'all', label: `Hepsini Sevk Et (${ready.length})`, disabled: false, hint: null, sackIds: ready.map((s) => s.id) };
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
