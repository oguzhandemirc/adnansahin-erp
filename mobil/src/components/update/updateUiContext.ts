// Güncelleme uyarısı bağlamı — HAFİF dosya: tüketiciler (ana menü, şerit, kilit, önizleme) Play
// kancası / gezinme zincirini çekmeden okur. Sahibi `UpdateProvider`.
import { createContext, useContext } from 'react';

import type { BannerAction, UpdateBanner } from '../../services/playUpdateBanner';

export interface UpdateUi {
  /** Görünen uyarı (önizleme açıksa sahte durum). */
  banner: UpdateBanner;
  onAction: (a: BannerAction) => void;
  /** Sunucu bu sürümü eski sayıyor (şerit metni politikadan). */
  policyOld: boolean;
  /** Zorunlu sürüm kilidi örtüsü. */
  locked: boolean;
  /** Kilit örtüsündeki "Güncelle": tam ekran Play akışı. */
  updateMandatory: () => void;
  /** Önizleme adımı (null = kapalı); yalnız geliştirme derlemesinde dolu olur. */
  previewStep: number | null;
  nextPreview: () => void;
}

const NOOP = () => {};

/** Sağlayıcı yokken (ekran testleri) varsayılan: hiçbir şey çizilmez. */
export const UpdateUiContext = createContext<UpdateUi>({
  banner: { kind: 'yok' },
  onAction: NOOP,
  policyOld: false,
  locked: false,
  updateMandatory: NOOP,
  previewStep: null,
  nextPreview: NOOP,
});

export function useUpdateUi(): UpdateUi {
  return useContext(UpdateUiContext);
}
