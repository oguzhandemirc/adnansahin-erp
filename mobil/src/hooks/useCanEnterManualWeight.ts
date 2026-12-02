import { useShippingManualWeightRestrictedEnabled } from './useFeatureFlags';
import { usePermissions } from './usePermission';
import { canEnterManualWeight } from './sackWeighFallback';

/**
 * Elle kg yolu bu kullanıcıya sunulur mu (Paketleme ⋮ "Elle kg gir" + kantar bağlı değilken
 * açılan elle giriş, Çuval Düzelt). ⚠️ Otorite SUNUCUDA; burada yalnız yol çizilmez/açılmaz.
 * Mobil `has()` domain joker'ini (`shipping:*`) tanımaz — sapma FAIL-CLOSED yönde ve zararsız.
 */
export function useCanEnterManualWeight(): boolean {
  const { has } = usePermissions();
  return canEnterManualWeight(useShippingManualWeightRestrictedEnabled(), has('shipping:write'));
}
