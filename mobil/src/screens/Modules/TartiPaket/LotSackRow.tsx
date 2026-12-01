import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Button, Icon, IconButton, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import { SackRollLine } from './SackRollLine';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { packingService, type PoolSack, type PoolSackSwatch } from '../../../services/packing.service';
import { sackRowKgText, sackRowMetaLead, sackRowMetaText } from './lotShip';
import { MISMATCH_FOOT, sackMismatchView, sackTagChips } from './sackOps';

// =============================================================================
// Paketleme PARTİ görünümünün kompakt çuval satırı — varsayılan KAPALI.
// Satır başında SEÇİM kutusu (dokunma seçer; masaüstü satır seçimi ikizi). Gövde:
// çuval no · iz çipleri / top · metraj · kg/"tartılmadı"; gövdeye dokununca çuval
// AKTİF olur (okutma hedefi) ve içerik açılır/kapanır. Tart ve ⋮ satırda kalır.
// AÇIK İÇERİK = masaüstü çuval editörü: içerik uyuşmazlığı uyarısı (`mismatch-check`),
// top başında seçim kutusu (seçim → "İşlemler": depoya çıkar / başka çuvala aktar /
// seçilenlerden yeni çuval), top 2. satırında kalite (`GET /sacks/:id/contents`),
// ✕ tek top çıkar, kartela çıkar. İki sorgu yalnız içerik AÇIKKEN koşar.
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
  /** Bu çuvalda seçili toplar (seçim başka çuvaldaysa boş). */
  rollSelected: ReadonlySet<string>;
  onToggleRoll: (rollId: string) => void;
  onRollOps: () => void;
  onClearRolls: () => void;
  onRemoveRoll: (rollId: string) => void;
  onRemoveSwatch: (swatch: PoolSackSwatch) => void;
}

const EMPTY: ReadonlySet<string> = new Set();

function MismatchBanner({ sackId, rollCount }: { sackId: string; rollCount: number }) {
  const q = useQuery({
    queryKey: ['sack-mismatch', sackId, rollCount],
    queryFn: async () => (await packingService.checkSackMismatches([sackId]))[sackId] ?? [],
    // Boş çuvalda uç çağrılmaz (masaüstüyle aynı).
    enabled: rollCount > 0,
    staleTime: 30_000,
  });
  const v = sackMismatchView(q.data);
  if (!v) return null;
  return (
    <View style={styles.bannerWrap} testID={`lot-sack-mismatch-${sackId}`}>
      {v.warning ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnTitle}>⚠ {v.warning.title}</Text>
          {v.warning.lines.map((l) => (
            <Text key={l.key} style={styles.warnLine}>
              <Text style={styles.mono}>{l.barcode}</Text> — {l.message}
            </Text>
          ))}
          {v.warning.more > 0 ? <Text style={styles.warnLine}>… ve {v.warning.more} top daha</Text> : null}
          <Text style={styles.warnFoot}>{MISMATCH_FOOT}</Text>
        </View>
      ) : null}
      {v.info ? <Text style={styles.infoBox}>{v.info}</Text> : null}
    </View>
  );
}

function SackContents(p: Pick<LotSackRowProps, 'sack' | 'rollSelected' | 'onToggleRoll' | 'onRollOps' | 'onClearRolls' | 'onRemoveRoll' | 'onRemoveSwatch'>) {
  const { sack } = p;
  const rollKey = sack.rolls.map((r) => r.id).join(',');
  const contentsQ = useQuery({
    queryKey: ['sack-contents', sack.id, rollKey],
    queryFn: async () => (await packingService.getSackContents(sack.id)).data,
    enabled: sack.rolls.length > 0,
    staleTime: 60_000,
  });
  const quality = new Map((contentsQ.data?.rolls ?? []).map((r) => [r.id, r.qualityGrade]));
  if (sack.rollCount + sack.swatchCount === 0 && sack.rolls.length === 0) {
    return <Text style={styles.empty}>Boş — “Top Okut” ile bu çuvala ekle</Text>;
  }
  const picked = p.rollSelected.size;
  return (
    <View style={styles.content}>
      <MismatchBanner sackId={sack.id} rollCount={sack.rolls.length} />
      {sack.rolls.map((r) => {
        const on = p.rollSelected.has(r.id);
        return (
          <View key={r.id} style={[styles.rollRow, on && styles.rollRowOn]}>
            <IconButton
              icon={on ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={22}
              iconColor={on ? colors.brand : colors.textSecondary}
              onPress={() => p.onToggleRoll(r.id)}
              style={styles.check}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${r.barcode ?? r.item.name} topunu seç`}
              testID={`lot-roll-check-${r.id}`}
            />
            <SackRollLine roll={r} quality={quality.get(r.id)} />
            <IconButton icon="close-circle" size={20} iconColor={colors.danger} onPress={() => p.onRemoveRoll(r.id)} accessibilityLabel="Topu çuvaldan çıkar" />
          </View>
        );
      })}
      {picked > 0 ? (
        <View style={styles.rollBar} testID={`lot-roll-bar-${sack.id}`}>
          <Text style={styles.rollBarText}>{picked} top seçili</Text>
          <TouchableRipple onPress={p.onClearRolls} style={styles.rollBarLink} accessibilityRole="button">
            <Text style={styles.rollBarLinkText}>Temizle</Text>
          </TouchableRipple>
          <Button mode="contained" compact icon="dots-horizontal" onPress={p.onRollOps} contentStyle={styles.rollBarBtn} testID={`lot-roll-ops-${sack.id}`}>
            İşlemler
          </Button>
        </View>
      ) : null}
      {sack.swatches.map((sw) => (
        <View key={sw.id} style={styles.rollRow} testID={`lot-swatch-${sw.id}`}>
          <View style={styles.flex}>
            <Text style={styles.swatchTitle} numberOfLines={1}>
              Kartela · {sw.item?.name ?? '—'}
              {sw.color ? ` · ${sw.color.name}` : ''}
            </Text>
            {sw.barcode ? <Text style={styles.swatchCode} numberOfLines={1}>{sw.barcode}</Text> : null}
          </View>
          <IconButton icon="close-circle" size={20} iconColor={colors.danger} onPress={() => p.onRemoveSwatch(sw)} accessibilityLabel="Kartelayı çuvaldan çıkar" />
        </View>
      ))}
    </View>
  );
}

export function LotSackRow(p: LotSackRowProps) {
  const { sack: s } = p;
  const chips = sackTagChips(s.tags);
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
          accessibilityLabel={`${s.sackNo}, ${sackRowMetaText(s)}${chips.length > 0 ? `, iz: ${chips.map((c) => c.name).join(', ')}` : ''}`}
        >
          <View style={styles.headInner}>
            <Icon source={p.expanded ? 'chevron-down' : 'chevron-right'} size={20} color={colors.textSecondary} />
            <View style={styles.flex}>
              <View style={styles.titleRow}>
                <Text style={styles.sackNo} numberOfLines={1}>{s.sackNo}</Text>
                {p.active && <Text style={styles.activeTag}>aktif</Text>}
                {s.notes ? <Icon source="comment-text-outline" size={14} color={colors.textSecondary} /> : null}
                {chips.length > 0 ? (
                  <View style={styles.chips} testID={`lot-sack-tags-${s.id}`}>
                    {chips.map((c) => (
                      <Text key={c.id} numberOfLines={1} style={[styles.chip, { backgroundColor: c.bg, color: c.fg }, c.faded && styles.chipFaded]}>
                        {c.name}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
              <Text style={styles.meta} numberOfLines={1}>
                {sackRowMetaLead(s)} ·{' '}
                <Text style={s.weightKg != null ? styles.kgOk : styles.kgMissing}>{sackRowKgText(s.weightKg)}</Text>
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
        <SackContents
          sack={s}
          rollSelected={p.rollSelected ?? EMPTY}
          onToggleRoll={p.onToggleRoll}
          onRollOps={p.onRollOps}
          onClearRolls={p.onClearRolls}
          onRemoveRoll={p.onRemoveRoll}
          onRemoveSwatch={p.onRemoveSwatch}
        />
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
  // Çuval no kırpılmaz; yer darsa iz çipleri kısalır.
  sackNo: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text, flexShrink: 0 },
  activeTag: {
    fontSize: typography.size.xs,
    fontWeight: '700',
    color: colors.textOnDark,
    backgroundColor: colors.brand,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    overflow: 'hidden',
  },
  chips: { flexDirection: 'row', gap: 4, flexShrink: 1, overflow: 'hidden' },
  chip: {
    fontSize: typography.size.xs,
    fontWeight: '700',
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    overflow: 'hidden',
    flexShrink: 1,
  },
  chipFaded: { opacity: 0.45 },
  meta: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 1 },
  kgOk: { color: colors.successDark, fontWeight: '700' },
  kgMissing: { color: colors.warningText },
  content: {
    paddingHorizontal: spacing.xs,
    paddingBottom: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rollRow: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2, borderRadius: radius.sm },
  rollRowOn: { backgroundColor: colors.brandSoft },
  rollBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.sm,
    marginVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brand,
  },
  rollBarText: { flex: 1, fontSize: typography.size.sm, fontWeight: '700', color: colors.brand },
  rollBarLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  rollBarLinkText: { fontSize: typography.size.sm, fontWeight: '700', color: colors.brand },
  rollBarBtn: { minHeight: 44 },
  bannerWrap: { gap: spacing.xs, paddingVertical: spacing.xs },
  warnBox: { borderWidth: 1, borderColor: palette.amber[500], backgroundColor: palette.amber[50], borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  warnTitle: { fontSize: typography.size.sm, fontWeight: '700', color: colors.warningText },
  warnLine: { fontSize: typography.size.xs, color: colors.text },
  warnFoot: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 2 },
  infoBox: { fontSize: typography.size.xs, color: colors.textSecondary, backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: spacing.sm },
  mono: { fontFamily: 'monospace' },
  swatchTitle: { fontSize: typography.size.sm, fontWeight: '600', color: colors.text },
  swatchCode: { fontFamily: 'monospace', fontSize: typography.size.xs, color: colors.textMuted, marginTop: 1 },
  empty: { fontSize: typography.size.xs, color: colors.textMuted, fontStyle: 'italic', paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
});
