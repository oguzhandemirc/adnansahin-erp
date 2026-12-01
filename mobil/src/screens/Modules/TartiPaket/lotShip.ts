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

/** Üst şeritteki seçim satırının sayısı: "3 seçili". */
export function selectionBarText(count: number): string {
  return `${count} seçili`;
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
