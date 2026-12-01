import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, IconButton, Text, TouchableRipple } from 'react-native-paper';
import { colors, radius, spacing, typography } from '../../../theme';
import type { SackSearchRow } from '../../../services/packing.service';
import { sackRowKgText, sackRowMetaLead } from './lotShip';
import { sackTagChips } from './sackOps';
import { sackRowWhere } from './sackSearch';

// =============================================================================
// "Tüm Çuvallar" satırı — parti içi `LotSackRow` başlığıyla AYNI biçim (çuval no · iz çipleri /
// top · metraj · kg, aynı biçimleyiciler `lotShip`/`sackOps`) + cari · parti/sevkiyat satırı.
// İçerik açılmaz: dokunuş çuvalı kendi carisi + partisi içinde açar (ekran karar verir).
// =============================================================================

export function SackSearchRowView({
  sack: s,
  onPress,
  select,
}: {
  sack: SackSearchRow;
  onPress: () => void;
  /** Yalnız depodaki çuvalda verilir (satır başı seçim kutusu); planlı/sevk edilmiş satırda yok. */
  select?: { selected: boolean; onToggle: () => void } | null;
}) {
  const chips = sackTagChips(s.tags);
  const where = sackRowWhere(s);
  return (
    <View style={[styles.card, styles.outer, select?.selected && styles.cardSelected]}>
      {select ? (
        <IconButton
          icon={select.selected ? 'checkbox-marked' : 'checkbox-blank-outline'}
          size={24}
          iconColor={select.selected ? colors.brand : colors.textSecondary}
          onPress={select.onToggle}
          style={styles.check}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: select.selected }}
          accessibilityLabel={`${s.sackNo} çuvalını seç`}
          testID={`sack-search-check-${s.id}`}
        />
      ) : null}
    <TouchableRipple
      onPress={onPress}
      style={styles.flex}
      accessibilityRole="button"
      accessibilityLabel={`${s.sackNo}, ${where}, ${sackRowMetaLead(s)}, ${sackRowKgText(s.weightKg)}`}
      testID={`sack-search-${s.id}`}
    >
      <View style={[styles.inner, select && styles.innerWithCheck]}>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text style={styles.sackNo} numberOfLines={1}>{s.sackNo}</Text>
            {s.hasNote ? <Icon source="comment-text-outline" size={14} color={colors.textSecondary} /> : null}
            {chips.length > 0 ? (
              <View style={styles.chips}>
                {chips.map((c) => (
                  <Text key={c.id} numberOfLines={1} style={[styles.chip, { backgroundColor: c.bg, color: c.fg }, c.faded && styles.chipFaded]}>
                    {c.name}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
          <Text style={[styles.where, !s.customer && styles.whereNone]} numberOfLines={1}>{where}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {sackRowMetaLead(s)} · <Text style={s.weightKg != null ? styles.kgOk : styles.kgMissing}>{sackRowKgText(s.weightKg)}</Text>
          </Text>
        </View>
        <Icon source={s.shipment ? 'truck-outline' : 'chevron-right'} size={22} color={colors.textMuted} />
      </View>
    </TouchableRipple>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: spacing.xs, backgroundColor: colors.surface },
  outer: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  cardSelected: { borderColor: colors.brand },
  // Kutu 48 dp dokunma hedefi (LotSackRow ile aynı).
  check: { margin: 0, width: 48, height: 48 },
  inner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: 64 },
  innerWithCheck: { paddingLeft: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  // Çuval no kırpılmaz; yer darsa iz çipleri kısalır (LotSackRow ile aynı).
  sackNo: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text, flexShrink: 0 },
  chips: { flexDirection: 'row', gap: 4, flexShrink: 1, overflow: 'hidden' },
  chip: { fontSize: typography.size.xs, fontWeight: '700', borderRadius: radius.sm, paddingHorizontal: 6, overflow: 'hidden', flexShrink: 1 },
  chipFaded: { opacity: 0.45 },
  where: { fontSize: typography.size.xs, color: colors.text, marginTop: 1 },
  whereNone: { color: colors.warningText },
  meta: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 1 },
  kgOk: { color: colors.successDark, fontWeight: '700' },
  kgMissing: { color: colors.warningText },
});
