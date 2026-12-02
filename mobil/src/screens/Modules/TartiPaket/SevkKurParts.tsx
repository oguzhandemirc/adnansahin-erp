import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Icon, Text, TextInput } from 'react-native-paper';
import { searchOutlineStyle } from '../../../components/searchField';
import { colors, radius, spacing, typography } from '../../../theme';

// =============================================================================
// Sevkiyat Kur ekranının küçük parçaları: uyarı kutusu (önizleme adımı kullanır) ve
// "Araca yüklenen çuval adedi" tek satırı (masaüstü `ShipmentSackCountField` aynası,
// telefon için kompakt). Müşteri satırı `SevkKurCustomer`, önizleme `SevkOnizleme`.
// =============================================================================

type Tone = 'warning' | 'danger' | 'info';
const TONE = {
  warning: { bg: colors.warningContainer, fg: colors.warningText, icon: 'alert-outline' },
  danger: { bg: colors.dangerContainer, fg: colors.dangerText, icon: 'alert-octagon-outline' },
  info: { bg: colors.infoContainer, fg: colors.infoText, icon: 'information-outline' },
} as const;

export function Notice({ tone, title, children, testID }: { tone: Tone; title?: string; children?: React.ReactNode; testID?: string }) {
  const t = TONE[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }]} testID={testID}>
      <Icon source={t.icon} size={18} color={t.fg} />
      <View style={styles.flex}>
        {title ? <Text style={[styles.noticeTitle, { color: t.fg }]}>{title}</Text> : null}
        {typeof children === 'string' ? <Text style={[styles.noticeText, { color: t.fg }]}>{children}</Text> : children}
      </View>
    </View>
  );
}

export function NoticeLine({ mono, text }: { mono: string; text: string }) {
  return (
    <Text style={styles.noticeText} numberOfLines={2}>
      <Text style={styles.mono}>{mono}</Text> — {text}
    </Text>
  );
}

/** "Araca yüklenen çuval adedi" — TEK satır: etiket solda, küçük sayı kutusu sağda (boş = beyan yok). */
export function SackCountField({ value, onChange, systemCount, invalid }: { value: string; onChange: (v: string) => void; systemCount: number; invalid: boolean }) {
  return (
    <View>
      <View style={styles.countRow}>
        <Text style={styles.countLabel}>Araca yüklenen çuval adedi</Text>
        <TextInput
          mode="outlined"
          dense
          keyboardType="number-pad"
          value={value}
          onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
          placeholder={String(systemCount)}
          maxLength={4}
          style={styles.countInput}
          contentStyle={styles.countContent}
          outlineStyle={searchOutlineStyle}
          accessibilityLabel={`Araca yüklenen çuval adedi, sistem ${systemCount} sayıyor, boş bırakılabilir`}
          error={invalid}
          testID="sevk-kur-sack-count"
        />
      </View>
      {invalid && <Text style={styles.error}>1 ile 9999 arasında bir sayı girin.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md },
  noticeTitle: { fontSize: typography.size.sm, fontWeight: '700' },
  noticeText: { fontSize: typography.size.xs, color: colors.text, marginTop: 1 },
  mono: { fontFamily: 'monospace', fontWeight: '700' },
  error: { fontSize: typography.size.xs, color: colors.dangerDark, marginTop: 2, textAlign: 'right' },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  countLabel: { flex: 1, fontSize: typography.size.sm, fontWeight: '600', color: colors.textSecondary },
  countInput: { width: 84, backgroundColor: colors.surface },
  countContent: { textAlign: 'center' },
});
