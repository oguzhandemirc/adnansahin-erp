// =============================================================================
// PAKETLEME PARTİ GÖRÜNÜMÜ — okutulan kod nereye düşer? (saf karar, 2026-12-01)
// =============================================================================
// Parti görünümü carinin YALNIZ bir partisini (ya da partisiz havuzu) gösterir.
// Aynı carinin BAŞKA partisindeki çuval okutulursa onu "aktif" yapmak listede
// görünmeyen bir çuvala top eklettirir → bunun yerine o partiye GEÇİLİR.
// Sıra `resolvePoolScan` ile aynı: önce ARAMA (elle kodlu çuval da bulunur),
// sonra sınıflandırma. Başka carinin çuvalı → bugünkü "Çuval bu havuzda değil".
// Parametresiz (eski) Paketleme görünümü bu kararı KULLANMAZ.
// =============================================================================
import { upperTr } from '../../../utils/trCase';
import { resolvePoolScan, type PoolScanDecision } from './resolvePoolScan';
import { POOL_LOT } from './sevkGiris';

export interface LotPoolSack {
  id: string;
  sackNo: string;
  packingGroupId?: string | null;
}

export type LotScanDecision<T extends LotPoolSack = LotPoolSack> =
  | PoolScanDecision
  /** Çuval aynı carinin başka partisinde (ya da havuzda) → o partiye geç, çuvalı aktif yap. */
  | { action: 'switch-lot'; sack: T; packingGroupId: string };

export function resolveLotScan<T extends LotPoolSack>(
  code: string,
  lotSacks: readonly T[],
  customerSacks: readonly T[],
  isSackKind: (code: string) => boolean,
): LotScanDecision<T> {
  const inLot = resolvePoolScan(code, lotSacks, isSackKind);
  if (inLot.action === 'select-sack') return inLot;
  const aranan = upperTr(code.trim());
  const other = customerSacks.find((s) => upperTr(s.sackNo.trim()) === aranan);
  if (other) return { action: 'switch-lot', sack: other, packingGroupId: other.packingGroupId ?? POOL_LOT };
  return inLot;
}

/** Parti değiştiren okumanın bildirimi: "Çuval <no> — parti <ad> açıldı". */
export function lotSwitchMessage(
  sackNo: string,
  packingGroupId: string,
  groups: readonly { id: string; name: string }[],
): string {
  if (packingGroupId === POOL_LOT) return `Çuval ${sackNo} — partisiz havuz açıldı`;
  const name = groups.find((g) => g.id === packingGroupId)?.name;
  return name ? `Çuval ${sackNo} — parti ${name} açıldı` : `Çuval ${sackNo} — partisi açıldı`;
}
