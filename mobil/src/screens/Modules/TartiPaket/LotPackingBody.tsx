import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TextInput } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import BottomActionBar, { type BottomAction } from '../../../components/BottomActionBar';
import HardwareTriggerHint from '../../../components/HardwareTriggerHint';
import { colors, radius, spacing, typography } from '../../../theme';
import { foldSearchText } from '../../../utils/searchFold';
import {
  shipmentDestinationLabels,
  type DestinationLock,
  type PoolSack,
  type PoolSackRoll,
  type PoolSackSwatch,
} from '../../../services/packing.service';
import { LotSackRow } from './LotSackRow';
import { lotTotals, lotTotalsText } from './sevkKur';
import { selectionBarText } from './lotShip';

// =============================================================================
// Paketleme PARTİ görünümünün gövdesi: tek satır özet şeridi (seçili partinin
// toplamı + metraj + yön rozeti) → seçim satırı (seçim varken) → kompakt çuval
// listesi (varsayılan kapalı, satır başında seçim kutusu) → ipucu → alt sabit menü.
// Bayrak/sorgu/mutasyon/seçim durumu ekranda; burası yalnız çizer.
// =============================================================================

/** Büyük partide arama kutusu (eski görünümdeki pencere eşiğiyle aynı). */
const SEARCH_THRESHOLD = 20;

export interface LotPackingBodyProps {
  loading: boolean;
  sacks: PoolSack[];
  activeSackId: string | null;
  onActivate: (sackId: string) => void;
  lock: DestinationLock | undefined;
  weighingSackId: string | null;
  weighBusy: boolean;
  onWeigh: (sack: PoolSack) => void;
  onMenu: (sack: PoolSack) => void;
  canMove: boolean;
  onMoveRoll: (sack: PoolSack, roll: PoolSackRoll) => void;
  onRemoveRoll: (rollId: string) => void;
  onRemoveSwatch: (sack: PoolSack, swatch: PoolSackSwatch) => void;
  /** Çuval seçimi (kısmi sevk) — kararlar `lotShip.ts`te. */
  selected: ReadonlySet<string>;
  onToggleSelect: (sackId: string) => void;
  onClearSelection: () => void;
  onSelectAll: () => void;
  /** Alt menünün üstündeki tek satır: `warn` = sevk engelinin nedeni, `info` = aktif çuval. */
  hint: { text: string; tone: 'warn' | 'info' } | null;
  actions: BottomAction[];
  /** Donanım okuyucu modunda menünün hemen üstündeki tetik ipucu (kamera modunda null). */
  scanHint?: string | null;
}

function DestinationBadge({ lock }: { lock: DestinationLock | undefined }) {
  if (!lock) return <Text style={styles.destHint}>yön okunuyor…</Text>;
  if (!lock.destination) return <Text style={styles.destHint}>yön ilk sevkte seçilir</Text>;
  const exp = lock.destination === 'EXPORT';
  return (
    <View style={[styles.destChip, exp && styles.destChipExport]} testID="lot-destination-badge">
      <Text style={styles.destChipText}>🔒 {shipmentDestinationLabels[lock.destination]}{exp ? ' · tartı zorunlu' : ''}</Text>
    </View>
  );
}

function SummaryStrip({ sacks, lock }: { sacks: PoolSack[]; lock: DestinationLock | undefined }) {
  return (
    <View style={styles.strip} testID="lot-summary-strip">
      <Icon source="sack" size={18} color={colors.brand} />
      <Text style={styles.stripText} numberOfLines={1}>{lotTotalsText(lotTotals(sacks))}</Text>
      <DestinationBadge lock={lock} />
    </View>
  );
}

/** Seçim varken özet şeridinin altındaki küçük satır: "3 seçili · Temizle · Tümünü seç". */
function SelectionBar({ count, total, onClear, onSelectAll }: { count: number; total: number; onClear: () => void; onSelectAll: () => void }) {
  return (
    <View style={styles.selBar} testID="lot-selection-bar">
      <Icon source="checkbox-multiple-marked" size={16} color={colors.brand} />
      <Text style={styles.selText}>{selectionBarText(count)}</Text>
      <Button compact mode="text" onPress={onClear} labelStyle={styles.selBtn} testID="lot-selection-clear">
        Temizle
      </Button>
      {count < total && (
        <Button compact mode="text" onPress={onSelectAll} labelStyle={styles.selBtn} testID="lot-selection-all">
          Tümünü seç
        </Button>
      )}
    </View>
  );
}

export function LotPackingBody(p: LotPackingBodyProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState('');
  const q = foldSearchText(search);
  const shown = q ? p.sacks.filter((s) => foldSearchText(s.sackNo).includes(q)) : p.sacks;

  const press = (id: string) => {
    p.onActivate(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const header = (
    <View>
      <SummaryStrip sacks={p.sacks} lock={p.lock} />
      {p.selected.size > 0 && (
        <SelectionBar count={p.selected.size} total={p.sacks.length} onClear={p.onClearSelection} onSelectAll={p.onSelectAll} />
      )}
      {p.sacks.length > SEARCH_THRESHOLD && (
        <TextInput
          mode="outlined"
          dense
          placeholder="Çuval ara (kod)…"
          value={search}
          onChangeText={setSearch}
          left={<TextInput.Icon icon="magnify" />}
          right={search ? <TextInput.Icon icon="close" onPress={() => setSearch('')} /> : undefined}
          style={styles.search}
        />
      )}
    </View>
  );

  return (
    <View style={styles.root}>
      {p.loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.brand} />
          <Text style={styles.muted}>Çuvallar yükleniyor…</Text>
        </View>
      ) : (
        <FlashList
          data={shown}
          keyExtractor={(s) => s.id}
          extraData={{ expanded, active: p.activeSackId, weighing: p.weighingSackId, busy: p.weighBusy, selected: p.selected }}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {q ? `“${search}” ile eşleşen çuval yok.` : p.scanHint ? 'Bu partide çuval yok — “Yeni Çuval” aç ya da tetik tuşuyla top okut (ilk çuval otomatik açılır).' : 'Bu partide çuval yok — “Yeni Çuval” aç ya da “Top Okut” (ilk çuval otomatik açılır).'}
            </Text>
          }
          renderItem={({ item: s }) => (
            <LotSackRow
              sack={s}
              active={s.id === p.activeSackId}
              expanded={expanded.has(s.id)}
              selected={p.selected.has(s.id)}
              onToggleSelect={() => p.onToggleSelect(s.id)}
              onPress={() => press(s.id)}
              weighing={p.weighingSackId === s.id}
              weighBusy={p.weighBusy}
              onWeigh={() => p.onWeigh(s)}
              onMenu={() => p.onMenu(s)}
              canMove={p.canMove}
              onMoveRoll={(r) => p.onMoveRoll(s, r)}
              onRemoveRoll={p.onRemoveRoll}
              onRemoveSwatch={(sw) => p.onRemoveSwatch(s, sw)}
            />
          )}
        />
      )}
      {p.hint ? (
        <Text style={[styles.hint, p.hint.tone === 'info' && styles.hintInfo]} numberOfLines={2} testID="lot-hint">
          {p.hint.text}
        </Text>
      ) : null}
      <BottomActionBar
        actions={p.actions}
        above={p.scanHint ? <HardwareTriggerHint compact label={p.scanHint} /> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  listContent: { padding: spacing.sm, paddingBottom: spacing.xl },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  muted: { fontSize: typography.size.sm, color: colors.textMuted },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stripText: { flex: 1, fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  destChip: { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2, backgroundColor: colors.brand },
  destChipExport: { backgroundColor: colors.info },
  destChipText: { fontSize: typography.size.xs, fontWeight: '700', color: colors.textOnDark },
  destHint: { fontSize: typography.size.xs, color: colors.textSecondary, fontStyle: 'italic' },
  selBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    marginTop: -spacing.xs,
    marginBottom: spacing.xs,
  },
  selText: { flex: 1, fontSize: typography.size.sm, fontWeight: '700', color: colors.brand },
  selBtn: { fontSize: typography.size.sm, marginHorizontal: spacing.sm, marginVertical: spacing.xs },
  search: { marginBottom: spacing.sm },
  empty: { fontSize: typography.size.sm, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg, paddingHorizontal: spacing.md },
  hint: {
    fontSize: typography.size.xs,
    fontWeight: '700',
    color: colors.warningText,
    textAlign: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  hintInfo: { color: colors.textSecondary, fontWeight: '600' },
});
