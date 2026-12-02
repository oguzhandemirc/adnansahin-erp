import React from 'react';
import { RefreshControl } from 'react-native';
import type { ManualRefresh } from '../hooks/useManualRefresh';
import { useRefreshFeedback } from '../hooks/useRefreshFeedback';
import { colors } from '../theme';

// =============================================================================
// Liste ÇEK-BIRAK yenilemesi — başlıktaki yenile (↻) düğmesinin yerine (Sevkiyat
// ekranları, 2026-12-02). Aynı `useManualRefresh` nesnesini alır: çekince ekranın
// düğmesinin yenilediği HER sorgu yenilenir, gösterge `refreshing` bitince kapanır,
// bitişte düğmeyle AYNI haptic + toast (`useRefreshFeedback`; hata "Yenileme başarısız").
// Dönen eleman FlatList / FlashList / ScrollView `refreshControl`üne verilir; boş
// listede de çekilebilsin diye içerik kabı `flexGrow: 1` olmalı.
// =============================================================================

export function usePullRefresh(r: ManualRefresh): React.ReactElement<React.ComponentProps<typeof RefreshControl>> {
  useRefreshFeedback(r);
  return (
    <RefreshControl
      refreshing={r.refreshing}
      onRefresh={r.onRefresh}
      colors={[colors.brand]}
      tintColor={colors.brand}
      progressBackgroundColor={colors.surface}
    />
  );
}
