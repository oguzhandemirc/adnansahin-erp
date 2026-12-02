import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import { packingService } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { useAttemptToken } from '../../../offline/attemptToken';

/** Carinin depodaki çuvalları — Paketleme listesinin TEK sorgu tanımı (anahtar + uç). */
export const poolSacksQuery = (customerId: string) => ({
  queryKey: ['pool-sacks', customerId] as const,
  queryFn: () => packingService.listCustomerPoolSacks(customerId),
});

export interface OpenSackOptions {
  customerId: string;
  branchId: string | null;
  /** Sevk partisi: çuval bu partide doğar; yoksa partisiz havuzda. */
  packingGroupId?: string;
  /** "Yeni Çuval" ile çuval açıldı (sunucu kimliği). HATA ATMAMALI — atarsa açılmış çuval "açılamadı" görünür. */
  onOpened: (sackId: string) => void | Promise<void>;
}

/**
 * "Yeni Çuval" — Paketleme ve parti adımının ORTAK yolu (`POST /shipping/sacks`).
 * İdempotency (A4): token mantıksal "çuval aç" denemesi başına BİR kez üretilir — belirsiz
 * hatada retry AYNI token'la gider (backend mükerrer boş çuval yerine ilkini döner); başarıda
 * ve kesin 4xx'te yenilenir. Deneme tek: `open()` (tuş) ve `request()` (Paketleme'nin
 * ilk-okutma yolu, sessiz) aynı token'ı paylaşır.
 * Çift dokunuş tek çuval: uçuştaki çağrı varken `open()` yok sayılır (render beklemeden, ref).
 * `pending`, `onOpened` (ör. gezinme) bitene kadar true kalır → tuş pasif.
 * Hata: sunucu mesajı toast'ta, `onOpened` çağrılmaz (ekran değişmez).
 */
export function useOpenSack(o: OpenSackOptions) {
  const attempt = useAttemptToken();
  const inflight = useRef(false);
  const request = (): Promise<string> =>
    packingService
      .openSack({
        customerId: o.customerId,
        branchId: o.branchId,
        clientToken: attempt.token(),
        ...(o.packingGroupId ? { packingGroupId: o.packingGroupId } : {}),
      })
      .then(
        (res) => {
          attempt.onSuccess(); // başarı → sonraki açılış taze token
          return res.data.id;
        },
        (e: unknown) => {
          attempt.onFailure(e);
          throw e;
        },
      );
  const mut = useMutation({
    mutationFn: request,
    onSuccess: async (sackId) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({ type: 'success', text1: 'Çuval açıldı', text2: 'Topları bu çuvala okut.' });
      await o.onOpened(sackId);
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Çuval açılamadı', text2: e.message });
    },
  });
  const open = () => {
    if (inflight.current) return;
    inflight.current = true;
    void mut
      .mutateAsync()
      .catch(() => undefined) // hata onError'da gösterildi
      .finally(() => {
        inflight.current = false;
      });
  };
  return { open, request, pending: mut.isPending };
}
