import { useEffect, useMemo, useState } from 'react';
import type { PoolSack } from '../../../services/packing.service';
import { lotShipPlan, pruneSelection, selectAllIds } from './lotShip';
import { toggleId } from './sevkKur';

// =============================================================================
// Parti görünümünün çuval seçimi (ekran-hook; kararlar `lotShip.ts`te).
// "Tüm Çuvallar" da kullanır (yalnız depodaki satırlarla; anahtar = süzgeç/arama/sıralama).\n// Seçim parti değişince sıfırlanır; sevk edilen / taşınan çuval listeden düşünce
// seçimden de düşer (`pruneSelection`). Sevkiyat Kur'dan geri dönülürse seçim kalır.
// =============================================================================

export function useLotSelection<T extends Pick<PoolSack, 'id' | 'rollCount' | 'swatchCount' | 'weightKg'> & Partial<Pick<PoolSack, 'sackNo'>>>(
  sacks: readonly T[],
  lotKey: string | null,
  /** Seçim yokken sevk tuşunun göndereceği aktif çuval (`lotShipPlan`); arama ekranında yok. */
  activeId: string | null = null,
) {
  const [raw, setRaw] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    setRaw(new Set());
  }, [lotKey]);
  const selected = useMemo(() => pruneSelection(raw, sacks), [raw, sacks]);
  const plan = lotShipPlan(sacks, selected, activeId);
  return {
    selected,
    plan,
    toggle: (id: string) => setRaw((prev) => toggleId(pruneSelection(prev, sacks), id)),
    clear: () => setRaw(new Set()),
    selectAll: () => setRaw(selectAllIds(sacks)),
  };
}
