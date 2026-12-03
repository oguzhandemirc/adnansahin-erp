// =============================================================================
// Tambur "tekrar bas" adedi — kullanıcı tercihi hook'u (2026-12-03)
// =============================================================================
// Kaynak: hesaptaki tercih blob'u (`/auth/preferences` → `tambur.reprintCopies`).
// Kural ve gerekçeler `reprintCopies.ts` başlığında.
//
// ⚠️ queryKey KULLANICI KİMLİĞİNİ taşır: istasyon tableti vardiyada el
// değiştirir; önbellek oturum geçişinde zaten temizlenir (`clearUserScopedQueries`)
// ama anahtar ayrıca kullanıcıya bağlı ki A'nın tercihi hiçbir yarış anında B'nin
// kısa dokunuşuna sızmasın. `['preferences']` önekiyle diske yazılır (çevrimdışı
// açılışta da son bilinen tercih geçerli).
//
// ⚠️ YAZIM = TAZE OKU → BİRLEŞTİR → YAZ: PUT blob'un TAMAMINI değiştirir; önbellekteki
// (5 dk'ya kadar bayat) kopya üstüne yazmak, bu arada panelden kaydedilmiş bir
// tercihi silebilirdi. Kaydetmeden hemen önce sunucudaki güncel blob okunur.
// =============================================================================
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';

import { preferencesService } from '../../../services/preferences.service';
import { useAuthStore } from '../../../store/authStore';
import { useLabelCopiesSetting } from '../../../hooks/useFeatureFlags';
import {
  effectiveReprintCopies,
  readReprintCopiesPref,
  systemReprintCopies,
  withReprintCopiesPref,
} from './reprintCopies';

export function useTamburReprintCopies() {
  const userId = useAuthStore((s) => s.user?.userId ?? null);
  const labelCopies = useLabelCopiesSetting();
  const qc = useQueryClient();
  const queryKey = ['preferences', 'user', userId] as const;

  const q = useQuery({
    queryKey,
    queryFn: () => preferencesService.get(),
    enabled: !!userId,
    staleTime: 5 * 60_000,
  });

  // Oturum yoksa tercih YOK say (fail-closed = sistem ayarı, bugünkü davranış).
  const pref = userId ? readReprintCopiesPref(q.data) : null;
  const effective = effectiveReprintCopies(pref, labelCopies);

  const save = useMutation({
    mutationFn: async (copies: number | null) => {
      const fresh = await preferencesService.get();
      return preferencesService.save(withReprintCopiesPref(fresh, copies));
    },
    onSuccess: (saved) => {
      qc.setQueryData(queryKey, saved);
      // Aynı blob'u okuyan diğer mobil tüketiciler (modül sırası, fason varsayılanı).
      void qc.invalidateQueries({ queryKey: ['preferences'], exact: true });
    },
  });

  return {
    /** Kısa dokunuşun göndereceği adet — tercih yoksa undefined (parametresiz istek). */
    copies: effective.copies,
    /** Rozette gösterilen adet (tercih ya da sistem ayarı). */
    shown: effective.shown,
    source: effective.source,
    /** Sistem ayarındaki adet — panelde "varsayılana dön" etiketi için. */
    systemCopies: systemReprintCopies(labelCopies),
    /** Kaydet; `null` = tercihi kaldır (sistem ayarına dön). Sonucu toast'la
     *  bildirir, başarıyı döner. Kayıt düşerse tercih DEĞİŞMEDİ — sessiz geçmek
     *  operatöre "ayarladım" dedirtip eski adedi bastırırdı. */
    saveCopies: async (copies: number | null): Promise<boolean> => {
      try {
        await save.mutateAsync(copies);
      } catch {
        Toast.show({
          type: 'error',
          text1: 'Adet kaydedilemedi',
          text2: 'Bağlantını kontrol edip tekrar dene.',
        });
        return false;
      }
      Toast.show({
        type: 'success',
        text1:
          copies == null
            ? `Tekrar basma sistem ayarına döndü (×${systemReprintCopies(labelCopies)})`
            : `Tekrar basma adedi: ${copies}`,
      });
      return true;
    },
    saving: save.isPending,
  };
}
