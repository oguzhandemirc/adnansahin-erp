import React from 'react';
import { View, StyleSheet } from 'react-native';
import { ActivityIndicator, Icon, Text, TextInput } from 'react-native-paper';
import type { ShipmentPreview } from '../../../services/packing.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { previewWarnTone } from './sevkKur';

// =============================================================================
// Sevkiyat Kur ekranının küçük parçaları: uyarı kutusu, müşteri/parti kartı,
// "Araca yüklenen çuval adedi" alanı ve canlı önizleme (masaüstü
// `ShipmentSackCountField` + `ShipmentPreviewPanel` aynaları, telefon için kompakt).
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

export function CustomerCard({ customerName, lotName, branchName }: { customerName: string | null; lotName: string; branchName: string | null }) {
  return (
    <View style={styles.box} testID="sevk-kur-customer">
      <View style={styles.kv}>
        <Icon source="account" size={18} color={colors.brand} />
        <Text style={styles.kvValue} numberOfLines={1}>{customerName ?? '…'}</Text>
        <Text style={styles.kvTag}>çuvaldan · kilitli</Text>
      </View>
      {branchName ? <Text style={styles.kvSub}>Şube: {branchName}</Text> : null}
      <Text style={styles.kvSub}>Parti: {lotName}</Text>
    </View>
  );
}

export function SackCountField({ value, onChange, systemCount, invalid }: { value: string; onChange: (v: string) => void; systemCount: number; invalid: boolean }) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Araca yüklenen çuval adedi</Text>
      <Text style={styles.help}>Sistem {systemCount} çuval kaydı sayıyor. Mal birden çok çuvalla gidiyorsa fiili sayıyı yazın — irsaliyeye basılır. Boş = beyan yok.</Text>
      <TextInput
        mode="outlined"
        dense
        keyboardType="number-pad"
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
        placeholder="boş = beyan yok"
        maxLength={4}
        style={styles.countInput}
        accessibilityLabel="Araca yüklenen çuval adedi"
        error={invalid}
      />
      {invalid && <Text style={styles.error}>1 ile 9999 arasında bir sayı girin.</Text>}
    </View>
  );
}

const fmtM = (n: number) => `${n.toLocaleString('tr-TR', { useGrouping: false, maximumFractionDigits: 1 })} m`;

export function PreviewPanel({ preview, loading, error }: { preview: ShipmentPreview | undefined; loading: boolean; error: Error | null }) {
  if (loading) return <ActivityIndicator style={styles.loading} />;
  if (!preview) return <Text style={styles.help}>{error ? `Önizleme alınamadı: ${error.message}` : 'Önizleme alınamadı.'}</Text>;
  const { totals, warnings, lines } = preview;
  return (
    <View style={styles.previewWrap} testID="sevk-kur-preview">
      <View style={styles.totals}>
        <Text style={styles.totalsText}>
          {totals.sackCount} çuval · {fmtM(totals.totalMeters)} toplam
        </Text>
        {totals.surplusMeters > 0.5 && <Text style={styles.surplus}>Siparişe yazılmayan: {fmtM(totals.surplusMeters)}</Text>}
      </View>
      {warnings.map((w, i) => (
        <Notice key={`${i}-${w}`} tone={previewWarnTone(w)}>
          {w}
        </Notice>
      ))}
      {lines.length > 0 ? (
        lines.map((l) => {
          const full = l.allocated + 0.5 >= l.need;
          return (
            <View key={l.lineId} style={styles.line}>
              <Text style={styles.lineHead} numberOfLines={2}>
                <Text style={styles.mono}>{l.orderNumber}</Text> · {l.item}
                {l.color ? ` · ${l.color}` : ''}
                {l.width != null ? ` · ${l.width}cm` : ''}
              </Text>
              <Text style={styles.lineQty}>
                İhtiyaç {fmtM(l.need)} · Bu sevk <Text style={full ? styles.qtyFull : styles.qtyPart}>{fmtM(l.allocated)}</Text>
              </Text>
            </View>
          );
        })
      ) : (
        <Text style={styles.help}>Sipariş satırı tahsisi yok — mal siparişe sayılmadan çıkacak.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md },
  noticeTitle: { fontSize: typography.size.sm, fontWeight: '700' },
  noticeText: { fontSize: typography.size.xs, color: colors.text, marginTop: 1 },
  mono: { fontFamily: 'monospace', fontWeight: '700' },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface },
  title: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary },
  help: { fontSize: typography.size.xs, color: colors.textMuted, marginTop: spacing.xs },
  error: { fontSize: typography.size.xs, color: colors.dangerDark, marginTop: spacing.xs },
  countInput: { marginTop: spacing.sm, width: 160 },
  kv: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  kvValue: { flex: 1, fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  kvTag: { fontSize: typography.size.xs, color: colors.textMuted },
  kvSub: { fontSize: typography.size.sm, color: colors.textSecondary, marginTop: spacing.xs },
  loading: { marginVertical: spacing.md },
  previewWrap: { gap: spacing.sm },
  totals: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  totalsText: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  surplus: { fontSize: typography.size.xs, fontWeight: '700', color: colors.warningText },
  line: { paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  lineHead: { fontSize: typography.size.xs, color: colors.textSecondary },
  lineQty: { fontSize: typography.size.xs, color: colors.text, marginTop: 1 },
  qtyFull: { color: colors.successDark, fontWeight: '700' },
  qtyPart: { color: colors.warningText, fontWeight: '700' },
});
