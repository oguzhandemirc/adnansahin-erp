import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Icon, IconButton, Text, TouchableRipple } from 'react-native-paper';
import { SackRollLine } from './SackRollLine';
import { colors, radius, spacing, typography } from '../../../theme';
import type { PoolSack, PoolSackRoll, PoolSackSwatch } from '../../../services/packing.service';
import { sackRowKgText, sackRowMetaLead, sackRowMetaText } from './lotShip';

// =============================================================================
// Paketleme PARTİ görünümünün kompakt çuval satırı — varsayılan KAPALI.
// Satır başında SEÇİM kutusu (dokunma seçer; masaüstü satır seçimi ikizi). Gövde:
// çuval no · top · metraj · kg/"tartılmadı" · iz çipleri; gövdeye dokununca çuval
// AKTİF olur (okutma hedefi) ve içerik açılır/kapanır. Tart ve ⋮ satırda kalır;
// top taşı/çıkar ve kartela çıkar açık içerikte.
// =============================================================================

export interface LotSackRowProps {
  sack: PoolSack;
  active: boolean;
  expanded: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onPress: () => void;
  weighing: boolean;
  weighBusy: boolean;
  onWeigh: () => void;
  onMenu: () => void;
  /** Taşıma hedefi var mı (başka çuval) — yoksa taşı ikonu çizilmez. */
  canMove: boolean;
  onMoveRoll: (roll: PoolSackRoll) => void;
  onRemoveRoll: (rollId: string) => void;
  onRemoveSwatch: (swatch: PoolSackSwatch) => void;
}

function SackContents({ sack, canMove, onMoveRoll, onRemoveRoll, onRemoveSwatch }: Pick<LotSackRowProps, 'sack' | 'canMove' | 'onMoveRoll' | 'onRemoveRoll' | 'onRemoveSwatch'>) {
  if (sack.rollCount + sack.swatchCount === 0 && sack.rolls.length === 0) {
    return <Text style={styles.empty}>Boş — “Top Okut” ile bu çuvala ekle</Text>;
  }
  return (
    <View style={styles.content}>
      {sack.rolls.map((r) => (
        <View key={r.id} style={styles.rollRow}>
          <SackRollLine roll={r} />
          {canMove && (
            <IconButton icon="swap-horizontal" size={20} iconColor={colors.brand} onPress={() => onMoveRoll(r)} accessibilityLabel="Başka çuvala aktar" />
          )}
          <IconButton icon="close-circle" size={20} iconColor={colors.danger} onPress={() => onRemoveRoll(r.id)} accessibilityLabel="Topu çuvaldan çıkar" />
        </View>
      ))}
      {sack.swatches.map((sw) => (
        <View key={sw.id} style={styles.rollRow} testID={`lot-swatch-${sw.id}`}>
          <View style={styles.flex}>
            <Text style={styles.swatchTitle} numberOfLines={1}>
              Kartela · {sw.item?.name ?? '—'}
              {sw.color ? ` · ${sw.color.name}` : ''}
            </Text>
            {sw.barcode ? <Text style={styles.swatchCode} numberOfLines={1}>{sw.barcode}</Text> : null}
          </View>
          <IconButton icon="close-circle" size={20} iconColor={colors.danger} onPress={() => onRemoveSwatch(sw)} accessibilityLabel="Kartelayı çuvaldan çıkar" />
        </View>
      ))}
    </View>
  );
}

export function LotSackRow(p: LotSackRowProps) {
  const { sack: s } = p;
  const tags = s.tags ?? [];
  return (
    <View style={[styles.card, p.active && styles.cardActive]} testID={`lot-sack-${s.id}`}>
      <View style={styles.head}>
        <IconButton
          icon={p.selected ? 'checkbox-marked' : 'checkbox-blank-outline'}
          size={24}
          iconColor={p.selected ? colors.brand : colors.textSecondary}
          onPress={p.onToggleSelect}
          style={styles.check}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: p.selected }}
          accessibilityLabel={`${s.sackNo} çuvalını seç`}
          testID={`lot-sack-check-${s.id}`}
        />
        <TouchableRipple
          onPress={p.onPress}
          style={styles.flex}
          accessibilityRole="button"
          accessibilityState={{ expanded: p.expanded }}
          accessibilityLabel={`${s.sackNo}, ${sackRowMetaText(s)}`}
        >
          <View style={styles.headInner}>
            <Icon source={p.expanded ? 'chevron-down' : 'chevron-right'} size={20} color={colors.textSecondary} />
            <View style={styles.flex}>
              <View style={styles.titleRow}>
                <Text style={styles.sackNo} numberOfLines={1}>{s.sackNo}</Text>
                {p.active && <Text style={styles.activeTag}>aktif</Text>}
                {s.notes ? <Icon source="comment-text-outline" size={14} color={colors.textSecondary} /> : null}
              </View>
              <Text style={styles.meta} numberOfLines={1}>
                {sackRowMetaLead(s)} ·{' '}
                <Text style={s.weightKg != null ? styles.kgOk : styles.kgMissing}>{sackRowKgText(s.weightKg)}</Text>
                {tags.length > 0 ? ` · 🏷 ${tags.map((t) => t.name).join(', ')}` : ''}
              </Text>
            </View>
          </View>
        </TouchableRipple>
        <IconButton
          icon={p.weighing ? 'progress-clock' : 'scale'}
          size={22}
          iconColor={colors.textSecondary}
          disabled={p.weighBusy}
          onPress={p.onWeigh}
          accessibilityLabel="Çuvalı tart (kantardan oku ve kaydet)"
        />
        <IconButton icon="dots-vertical" size={22} iconColor={colors.textSecondary} onPress={p.onMenu} accessibilityLabel="Çuval işlemleri" />
      </View>
      {p.expanded && (
        <SackContents sack={s} canMove={p.canMove} onMoveRoll={p.onMoveRoll} onRemoveRoll={p.onRemoveRoll} onRemoveSwatch={p.onRemoveSwatch} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginBottom: spacing.xs,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  cardActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  head: { flexDirection: 'row', alignItems: 'center' },
  check: { margin: 0 },
  headInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs, minHeight: 52 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  sackNo: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text, flexShrink: 1 },
  activeTag: {
    fontSize: typography.size.xs,
    fontWeight: '700',
    color: colors.textOnDark,
    backgroundColor: colors.brand,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    overflow: 'hidden',
  },
  meta: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 1 },
  kgOk: { color: colors.successDark, fontWeight: '700' },
  kgMissing: { color: colors.warningText },
  content: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rollRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 2 },
  swatchTitle: { fontSize: typography.size.sm, fontWeight: '600', color: colors.text },
  swatchCode: { fontFamily: 'monospace', fontSize: typography.size.xs, color: colors.textMuted, marginTop: 1 },
  empty: { fontSize: typography.size.xs, color: colors.textMuted, fontStyle: 'italic', paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
});
