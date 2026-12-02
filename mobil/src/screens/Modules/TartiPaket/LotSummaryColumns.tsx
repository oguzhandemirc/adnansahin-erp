import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import { packingService, type PackingGroupSummary, type PackingLotCustomerSummary } from '../../../services/packing.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { lotSummaryColumns } from './lotList';

// =============================================================================
// Parti listesinin üstündeki CARİ ÖZETİ — tek ince şeritte yan yana en çok 4 sütun
// (üstte küçük etiket, altta kalın sayı). Dokunulmaz; kararlar `lotSummaryColumns`ta.
// =============================================================================

export function LotSummaryColumns(p: {
  customerId: string;
  summary: PackingLotCustomerSummary | undefined;
  openLots: PackingGroupSummary[] | undefined;
}) {
  // Açık siparişler — Sevkiyat Kur seçicisiyle aynı uç (arama yok).
  const orders = useQuery({
    queryKey: ['packing', 'open-orders', p.customerId, null, ''],
    queryFn: () => packingService.listOpenOrders({ customerId: p.customerId }),
    staleTime: 30_000,
  });
  const cols = lotSummaryColumns(p.summary, p.openLots, orders.data?.data);
  return (
    <View style={styles.strip} testID="lot-summary-columns">
      {cols.map((c, i) => (
        <View key={c.key} style={[styles.col, i > 0 && styles.colSep]} accessible accessibilityLabel={`${c.label}: ${c.value}`}>
          <Text style={styles.label} numberOfLines={1}>
            {c.label}
          </Text>
          <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {c.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // ≈ 58 dp: 6+6 iç boşluk + 16 etiket + 26 sayı + çerçeve.
  strip: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  col: { flex: 1, minWidth: 0, paddingHorizontal: spacing.sm },
  colSep: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
  label: { fontSize: typography.size.xs, lineHeight: 16, color: colors.textSecondary },
  value: { fontSize: typography.size.xl, lineHeight: 26, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
});
