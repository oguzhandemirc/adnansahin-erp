import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { colors, palette, radius, spacing, typography } from '../../../theme';

// =============================================================================
// Kompakt "çuval yığını" girişi — TEK SATIR (≈ 56 dp), kesik amber çerçeve: küçük ikon ·
// başlık · sağda soluk sayı ("1 çuval · 0 top") · ">" oku. Ortak: Sevkiyat girişindeki
// "Müşterisiz çuvallar" (`CustomerlessEntry`) ve parti adımındaki "Partisiz çuvallar (havuz)".
// Başlık 411 dp'de alfabe şeridi varken de tek satırda kalacak kadar kısa tutulur.
// =============================================================================

interface Props {
  title: string;
  /** Sağdaki soluk sayı; bilinmiyorsa "…". */
  meta: string;
  /** Yığın boşken başlık soluk. */
  dim?: boolean;
  onPress: () => void;
  testID?: string;
}

export function PoolEntryRow({ title, meta, dim = false, onPress, testID }: Props) {
  return (
    <TouchableRipple onPress={onPress} style={styles.row} accessibilityRole="button" accessibilityLabel={`${title}, ${meta}`} testID={testID}>
      <View style={styles.inner}>
        <Icon source="package-variant-closed" size={18} color={colors.textSecondary} />
        <Text style={[styles.name, dim && styles.nameDim]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
          {title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
        <Icon source="chevron-right" size={20} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.amber[500],
    backgroundColor: palette.amber[50],
    marginBottom: spacing.sm,
  },
  inner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  name: { flex: 1, fontSize: typography.size.base, fontWeight: typography.weight.bold, color: colors.text },
  nameDim: { color: colors.textSecondary },
  meta: { fontSize: typography.size.sm, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
});
