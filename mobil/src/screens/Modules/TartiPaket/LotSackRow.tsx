import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Icon, IconButton, Text, TouchableRipple } from 'react-native-paper';
import { MarqueeText } from '../../../components/motion';
import { colors, radius, spacing, typography } from '../../../theme';
import type { PoolSack, PoolSackRoll } from '../../../services/packing.service';

// =============================================================================
// Paketleme PARTİ görünümünün kompakt çuval satırı — varsayılan KAPALI.
// Tek satır: çuval no · top · kg/"tartılmadı" · iz (etiket) çipleri; dokununca çuval
// AKTİF olur (okutma hedefi) ve içerik (toplar) açılır/kapanır. Tart (tek dokunuş)
// ve ⋮ menü satırda kalır; top taşı/çıkar açık içerikte.
// =============================================================================

const kgText = (kg: number | null) => (kg != null ? `${kg.toLocaleString('tr-TR')} kg` : 'tartılmadı');
const mText = (m: number) => m.toLocaleString('tr-TR', { maximumFractionDigits: 2 });

export interface LotSackRowProps {
  sack: PoolSack;
  active: boolean;
  expanded: boolean;
  onPress: () => void;
  weighing: boolean;
  weighBusy: boolean;
  onWeigh: () => void;
  onMenu: () => void;
  /** Taşıma hedefi var mı (başka çuval) — yoksa taşı ikonu çizilmez. */
  canMove: boolean;
  onMoveRoll: (roll: PoolSackRoll) => void;
  onRemoveRoll: (rollId: string) => void;
}

function SackContents({ sack, canMove, onMoveRoll, onRemoveRoll }: Pick<LotSackRowProps, 'sack' | 'canMove' | 'onMoveRoll' | 'onRemoveRoll'>) {
  if (sack.rollCount + sack.swatchCount === 0 && sack.rolls.length === 0) {
    return <Text style={styles.empty}>Boş — “Top Okut” ile bu çuvala ekle</Text>;
  }
  return (
    <View style={styles.content}>
      {sack.rolls.map((r) => (
        <View key={r.id} style={styles.rollRow}>
          <View style={styles.flex}>
            <MarqueeText text={r.barcode ?? '—'} style={styles.rollBarcode} />
            <Text style={styles.rollMeta}>
              {r.item.name}
              {r.color ? ` · ${r.color.name}` : ''} · {mText(r.currentQty)}m
            </Text>
          </View>
          {canMove && (
            <IconButton icon="swap-horizontal" size={20} iconColor={colors.brand} onPress={() => onMoveRoll(r)} accessibilityLabel="Başka çuvala aktar" />
          )}
          <IconButton icon="close-circle" size={20} iconColor={colors.danger} onPress={() => onRemoveRoll(r.id)} accessibilityLabel="Topu çuvaldan çıkar" />
        </View>
      ))}
      {sack.swatches.map((sw) => (
        <Text key={sw.id} style={styles.rollMeta}>
          Kartela · {sw.item?.name ?? '—'}
          {sw.color ? ` · ${sw.color.name}` : ''}
        </Text>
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
        <TouchableRipple onPress={p.onPress} style={styles.flex} accessibilityRole="button" accessibilityState={{ expanded: p.expanded }}>
          <View style={styles.headInner}>
            <Icon source={p.expanded ? 'chevron-down' : 'chevron-right'} size={20} color={colors.textSecondary} />
            <View style={styles.flex}>
              <View style={styles.titleRow}>
                <Text style={styles.sackNo} numberOfLines={1}>{s.sackNo}</Text>
                {p.active && <Text style={styles.activeTag}>aktif</Text>}
                {s.notes ? <Icon source="comment-text-outline" size={14} color={colors.textSecondary} /> : null}
              </View>
              <Text style={styles.meta} numberOfLines={1}>
                {s.rollCount} top{s.swatchCount > 0 ? ` · ${s.swatchCount} kartela` : ''} ·{' '}
                <Text style={s.weightKg != null ? styles.kgOk : styles.kgMissing}>{kgText(s.weightKg)}</Text>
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
      {p.expanded && <SackContents sack={s} canMove={p.canMove} onMoveRoll={p.onMoveRoll} onRemoveRoll={p.onRemoveRoll} />}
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
  headInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: spacing.sm, paddingVertical: spacing.xs, minHeight: 52 },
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
  rollBarcode: { fontFamily: 'monospace', fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  rollMeta: { fontSize: typography.size.xs, color: colors.textMuted, marginTop: 2 },
  empty: { fontSize: typography.size.xs, color: colors.textMuted, fontStyle: 'italic', paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
});
