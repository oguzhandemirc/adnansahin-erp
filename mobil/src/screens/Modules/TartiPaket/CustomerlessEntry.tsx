import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import { packingService } from '../../../services/packing.service';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { CUSTOMERLESS_ENTRY_TITLE, customerlessEntryMeta } from './sevkGiris';

/**
 * Sabit "Müşterisiz çuvallar (genel stok)" girişi — arama ve "Yalnız çuvalı olanlar"dan
 * BAĞIMSIZ, hep cari listesinin başında; müşterisiz çuval yokken de açılır (yeni çuval
 * oradan). Sayı ayrı, aramasız ilk sayfa sorgusundan (sunucu kovayı yalnız çuval varken
 * ekler); anahtar `['sack-search','customers', …]` önekinde → liste tazelenince o da tazelenir.
 */
export function CustomerlessEntry({ onPress }: { onPress: () => void }) {
  const q = useQuery({
    queryKey: ['sack-search', 'customers', 'customerless-entry'],
    queryFn: () => packingService.listSackCustomers({ withSacksOnly: true, limit: 1 }),
    staleTime: 10_000,
  });
  const meta = customerlessEntryMeta(q.data?.data?.items);
  return (
    <TouchableRipple
      onPress={onPress}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${CUSTOMERLESS_ENTRY_TITLE}${meta ? `, ${meta}` : ''}`}
      testID="sevk-giris-customerless"
    >
      <View style={styles.inner}>
        <Icon source="package-variant-closed" size={22} color={colors.textSecondary} />
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={2}>{CUSTOMERLESS_ENTRY_TITLE}</Text>
          <Text style={styles.meta} numberOfLines={1}>{meta ?? '…'}</Text>
        </View>
        <Icon source="chevron-right" size={24} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
    justifyContent: 'center',
    backgroundColor: palette.amber[50],
    borderColor: palette.amber[500],
    borderStyle: 'dashed',
  },
  inner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  text: { flex: 1 },
  name: { fontSize: typography.size.lg, fontWeight: typography.weight.bold, color: colors.text },
  meta: { fontSize: typography.size.sm, color: colors.textSecondary, marginTop: 2 },
});
