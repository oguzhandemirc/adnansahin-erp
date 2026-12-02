import { useEffect, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';

// =============================================================================
// Manuel yenileme bitişinin geri bildirimi — TEK KAYNAK: başlıktaki `RefreshButton`
// ve liste çek-bırak'ı (`usePullRefresh`) aynı haptic + toast'ı verir.
// `refreshing` true→false geçişinde: hata → error haptic + "Yenileme başarısız" toast'ı
// (mesajla); başarı → success haptic + (verildiyse) başarı toast'ı.
// =============================================================================

export interface RefreshFeedbackState {
  refreshing: boolean;
  isError?: boolean;
  errorMessage?: string;
  successMessage?: string;
}

export function useRefreshFeedback({ refreshing, isError = false, errorMessage, successMessage }: RefreshFeedbackState): void {
  const prevRefreshing = useRef(refreshing);
  useEffect(() => {
    if (prevRefreshing.current && !refreshing) {
      if (isError) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        Toast.show({
          type: 'error',
          text1: 'Yenileme başarısız',
          text2: errorMessage,
        });
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (successMessage) {
          Toast.show({ type: 'success', text1: successMessage });
        }
      }
    }
    prevRefreshing.current = refreshing;
  }, [refreshing, isError, errorMessage, successMessage]);
}
