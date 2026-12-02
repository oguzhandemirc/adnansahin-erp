import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../../../navigation/types';
import type { PackingGroupSummary } from '../../../services/packing.service';
import { colors, spacing } from '../../../theme';
import { POOL_LOT, lotRowParams, lotStepDecision } from './sevkGiris';

// =============================================================================
// Parti adımı atlama (ekran-hook; karar `lotStepDecision`, `sevkGiris.test.ts`).
// Açık parti yoksa ara ekran `replace` ile havuz görünümüne geçer → geri tuşu cari
// listesine döner. Karar ekranın İLK çözümünde bir kez verilir: ara ekran bir kez
// gösterildiyse sonradan boşalan liste (parti silindi) onu atlatmaz.
// =============================================================================

export function useLotStepSkip(
  customerId: string,
  q: { data?: { data: PackingGroupSummary[] }; isFetching: boolean; isError: boolean },
): boolean {
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const [shown, setShown] = useState(false);
  const skipped = useRef(false);
  const d = lotStepDecision({ lots: q.data?.data, isFetching: q.isFetching, isError: q.isError });
  useEffect(() => {
    if (shown || skipped.current) return;
    if (d === 'show') setShown(true);
    else if (d === 'skip') {
      skipped.current = true;
      nav.replace('Paketleme', lotRowParams(customerId, POOL_LOT));
    }
  }, [d, shown, nav, customerId]);
  return shown || d === 'show';
}

/** Karar beklenirken nötr gövde (liste/menü çizilmez → ara ekran "bir an" görünmez). */
export function LotStepSkeleton() {
  return (
    <View style={styles.box} testID="lot-step-skeleton">
      <ActivityIndicator color={colors.brand} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', paddingTop: spacing.xxl },
});
