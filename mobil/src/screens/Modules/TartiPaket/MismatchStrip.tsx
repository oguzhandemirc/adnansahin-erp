import React, { useState } from 'react';
import { StyleSheet, Text as RNText, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { colors, palette, radius, spacing, typography } from '../../../theme';

// =============================================================================
// İçerik uyuşmazlığı ŞERİDİ — tek satır, varsayılan KAPALI (kullanıcı 2026-12-03: "bu
// siparişe uygun olmayabilir" bölümü çok yer kaplıyordu). Kapalıyken: ⚠ başlık + "Ayrıntı ⌄";
// dokununca top satırları (barkod — neden), "… ve N top daha", bilgi ve dip notu altında
// açılır (InfoHint deseni: genişleyen satır, modal yok). Hangi topun uygunsuz sayıldığı
// saf modüllerde (`sevkKur.mismatchSummary`, `sackOps.sackMismatchView`) — burası yalnız sunum.
// =============================================================================

export interface MismatchStripLine {
  key: string;
  barcode: string;
  message: string;
}

export function MismatchStrip(p: {
  /** Tek satırlık başlık ("3 top bu müşteri için uygun olmayabilir"). */
  title: string;
  lines: readonly MismatchStripLine[];
  /** Listelenmeyen top sayısı (0 → satır yok). */
  more?: number;
  /** Ek gri bilgi (ör. "başka müşteri için üretilmişti"). */
  info?: string | null;
  foot?: string;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  const fg = colors.warningText;
  return (
    <View style={styles.box} testID={p.testID}>
      <TouchableRipple
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={p.title}
        accessibilityHint={open ? 'Ayrıntıyı gizler' : 'Hangi topların uygun olmayabileceğini gösterir'}
        accessibilityState={{ expanded: open }}
        testID={`${p.testID}-toggle`}
      >
        <View style={styles.row}>
          <Icon source="alert-outline" size={16} color={fg} />
          <Text style={[styles.title, { color: fg }]} numberOfLines={1}>
            {p.title}
          </Text>
          <Text style={[styles.toggle, { color: fg }]}>{open ? 'Gizle' : 'Ayrıntı'}</Text>
          <Icon source={open ? 'chevron-up' : 'chevron-down'} size={18} color={fg} />
        </View>
      </TouchableRipple>
      {open ? (
        <View style={styles.body} testID={`${p.testID}-detail`}>
          {p.lines.map((l) => (
            <Text key={l.key} style={styles.line} numberOfLines={2}>
              <RNText style={styles.mono}>{l.barcode}</RNText> — {l.message}
            </Text>
          ))}
          {p.more && p.more > 0 ? <Text style={styles.line}>… ve {p.more} top daha</Text> : null}
          {p.info ? <Text style={styles.info}>{p.info}</Text> : null}
          {p.foot ? <Text style={styles.foot}>{p.foot}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Yalnız bilgi varsa (uyarı yok): aynı tek satır, gri ton, dokununca tam metin. */
export function InfoStrip({ text, testID }: { text: string; testID: string }) {
  const [open, setOpen] = useState(false);
  return (
    <TouchableRipple
      onPress={() => setOpen((o) => !o)}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ expanded: open }}
      style={styles.infoBox}
      testID={testID}
    >
      <View style={styles.row}>
        <Icon source="information-outline" size={16} color={colors.textSecondary} />
        <Text style={styles.infoTitle} numberOfLines={open ? undefined : 1}>
          {text}
        </Text>
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: palette.amber[500], backgroundColor: palette.amber[50], borderRadius: radius.md, overflow: 'hidden' },
  // Tek satır; 40 dp dokunma yüksekliği (satırı şişirmeden parmakla vurulabilir).
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 40, paddingHorizontal: spacing.sm },
  title: { flex: 1, minWidth: 0, fontSize: typography.size.sm, fontWeight: '700' },
  toggle: { fontSize: typography.size.xs, fontWeight: '700', flexShrink: 0 },
  body: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm, gap: 2 },
  line: { fontSize: typography.size.xs, color: colors.text },
  mono: { fontFamily: 'monospace' },
  info: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 2 },
  foot: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 2 },
  infoBox: { backgroundColor: colors.surfaceMuted, borderRadius: radius.md },
  infoTitle: { flex: 1, minWidth: 0, fontSize: typography.size.xs, color: colors.textSecondary, paddingVertical: spacing.xs },
});
