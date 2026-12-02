import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { ActivityIndicator, Icon, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import { searchOutlineStyle } from '../../../components/searchField';
import { usePullRefresh } from '../../../components/usePullRefresh';
import type { ManualRefresh } from '../../../hooks/useManualRefresh';
import BottomActionBar, { type BottomAction } from '../../../components/BottomActionBar';
import HardwareTriggerHint from '../../../components/HardwareTriggerHint';
import { colors, radius, spacing, typography } from '../../../theme';
import { foldSearchText } from '../../../utils/searchFold';
import type { DestinationLock, PoolSack, PoolSackSwatch } from '../../../services/packing.service';
import { LotSackRow } from './LotSackRow';
import type { RollSelection } from './sackOps';
import { lotTotals } from './sevkKur';
import {
  EXPORT_BADGE_TEXT,
  STRIP_MIN_FONT_SCALE,
  STRIP_ROW1_H,
  STRIP_ROW2_H,
  lotStripModel,
  type StripLayout,
} from './lotShip';
import { lotNoteStripText } from './lotManage';
import { EMPTY_EXPAND, expandForActive, toggleExpand, type SackExpandState } from './sackExpand';

const NO_ROLLS: ReadonlySet<string> = new Set();
/** 44 dp bağlantı + 2+2 dp → dokunma hedefi 48 dp. */
const LINK_HIT_SLOP = { top: 2, bottom: 2, left: 4, right: 4 };

// =============================================================================
// Paketleme PARTİ görünümünün gövdesi: sabit yükseklikli özet şeridi (parti
// toplamı ya da seçimin toplamı + yurtdışı rozeti + seçim bağlantıları) → kompakt çuval
// listesi (kapalı; AKTİF çuval kendiliğinden açık — `sackExpand.ts`; satır başında seçim
// kutusu) → ipucu → alt sabit menü.
// Bayrak/sorgu/mutasyon/seçim durumu ekranda; burası yalnız çizer.
// =============================================================================

/** Büyük partide arama kutusu (eski görünümdeki pencere eşiğiyle aynı). */
const SEARCH_THRESHOLD = 20;

export interface LotPackingBodyProps {
  loading: boolean;
  /** Çek-bırak yenileme (ekranın `useManualRefresh`i; başlıkta yenile düğmesi yok). */
  refresh: ManualRefresh;
  sacks: PoolSack[];
  activeSackId: string | null;
  onActivate: (sackId: string) => void;
  lock: DestinationLock | undefined;
  weighingSackId: string | null;
  weighConnectingId: string | null;
  weighBusy: boolean;
  onWeigh: (sack: PoolSack) => void;
  onMenu: (sack: PoolSack) => void;
  /** Açık çuvalda top seçimi (tek çuvalda yaşar; kararlar `sackOps.ts`te). */
  rollSel: RollSelection;
  onToggleRoll: (sack: PoolSack, rollId: string) => void;
  onRollOps: (sack: PoolSack) => void;
  onClearRolls: () => void;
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
  /**
   * Parti notu satırı (yalnız sevk partisi modunda, parti içindeyken): özet şeridinin altında
   * tek satır, dokununca "Adı / notu düzenle". Satır HEP aynı yerde durur (notsuzken çağrı metni).
   */
  lotNote?: { note: string | null; onPress: (() => void) | null } | null;
}

function LotNoteLine({ note, onPress }: { note: string | null; onPress: (() => void) | null }) {
  const n = lotNoteStripText(note);
  const body = (
    <View style={styles.noteRow}>
      <Icon source="message-text-outline" size={16} color={colors.textSecondary} />
      <Text style={[styles.noteText, n.empty && styles.noteEmpty]} numberOfLines={1} ellipsizeMode="tail">
        {n.text}
      </Text>
      {onPress ? <Icon source="pencil-outline" size={16} color={colors.textMuted} /> : null}
    </View>
  );
  if (!onPress) return n.empty ? null : body;
  return (
    <TouchableRipple onPress={onPress} style={styles.noteTouch} accessibilityRole="button" accessibilityLabel={n.empty ? 'Parti notu ekle' : `Parti notu: ${n.text}. Düzenle`} testID="lot-note-line">
      {body}
    </TouchableRipple>
  );
}

/** Yön rozeti — YALNIZ yurtdışında (yurtiçi/yön bilinmiyor → hiç çizilmez). */
function ExportBadge() {
  return (
    <View style={styles.destChip} testID="lot-destination-badge">
      <Text style={styles.destChipText} numberOfLines={1}>🔒 {EXPORT_BADGE_TEXT}</Text>
    </View>
  );
}

function StripLink({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <TouchableRipple onPress={onPress} hitSlop={LINK_HIT_SLOP} style={styles.stripLink} accessibilityRole="button" testID={testID}>
      <Text style={styles.stripLinkText}>{label}</Text>
    </TouchableRipple>
  );
}

/** Kartela / rozet — yerleşimin verdiği satırdaysa çizilir. */
function StripExtras({ row, kartela, lay }: { row: 1 | 2; kartela: string | null; lay: StripLayout }) {
  return (
    <>
      {kartela && lay.kartelaRow === row ? <Text style={styles.stripSecondary}>{kartela}</Text> : null}
      {lay.badgeRow === row ? <ExportBadge /> : null}
    </>
  );
}

/**
 * Özet şeridi — olabildiğince TEK satır, yüksekliği SABİT ve seçimden bağımsız (liste kaymaz):
 * 1. satır sayılar (seçim varken seçimin toplamı + sağda "Temizle · Tümünü seç"); kartela ve
 * yurtdışı rozeti sığarsa 1. satırda, sığmazsa 2. satırda. Kararlar `lotStripModel`de (lotShip.ts).
 */
function SummaryStrip(p: {
  sacks: PoolSack[];
  lock: DestinationLock | undefined;
  selected: ReadonlySet<string>;
  onClear: () => void;
  onSelectAll: () => void;
}) {
  const picked = p.selected.size > 0 ? p.sacks.filter((s) => p.selected.has(s.id)) : [];
  const selecting = picked.length > 0;
  const { lines, layout: lay } = lotStripModel(lotTotals(p.sacks), selecting ? lotTotals(picked) : null, p.lock?.destination);
  return (
    <View style={[styles.strip, { height: lay.height }, selecting && styles.stripSelecting]} testID="lot-summary-strip">
      <View style={styles.stripRow1}>
        <Text
          style={[styles.stripText, selecting && styles.stripTextSel]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={STRIP_MIN_FONT_SCALE}
          testID={selecting ? 'lot-selection-bar' : undefined}
        >
          {lines.primary}
        </Text>
        {selecting ? (
          <>
            <StripLink label="Temizle" onPress={p.onClear} testID="lot-selection-clear" />
            {picked.length < p.sacks.length ? (
              <StripLink label="Tümünü seç" onPress={p.onSelectAll} testID="lot-selection-all" />
            ) : null}
          </>
        ) : (
          <StripExtras row={1} kartela={lines.kartela} lay={lay} />
        )}
      </View>
      {lay.rows === 2 ? (
        <View style={styles.stripRow2}>
          <StripExtras row={2} kartela={lines.kartela} lay={lay} />
        </View>
      ) : null}
    </View>
  );
}

/** Listenin başı: özet şeridi → parti notu satırı → (büyük partide) çuval araması. */
function BodyHeader({ p, search, onSearch }: { p: LotPackingBodyProps; search: string; onSearch: (v: string) => void }) {
  return (
    <View>
      <SummaryStrip sacks={p.sacks} lock={p.lock} selected={p.selected} onClear={p.onClearSelection} onSelectAll={p.onSelectAll} />
      {p.lotNote ? <LotNoteLine note={p.lotNote.note} onPress={p.lotNote.onPress} /> : null}
      {p.sacks.length > SEARCH_THRESHOLD && (
        <TextInput
          mode="outlined"
          outlineStyle={searchOutlineStyle}
          dense
          placeholder="Çuval ara (kod)…"
          value={search}
          onChangeText={onSearch}
          left={<TextInput.Icon icon="magnify" />}
          right={search ? <TextInput.Icon icon="close" onPress={() => onSearch('')} /> : undefined}
          style={styles.search}
        />
      )}
    </View>
  );
}

export function LotPackingBody(p: LotPackingBodyProps) {
  const [exp, setExp] = useState<SackExpandState>(() => expandForActive(EMPTY_EXPAND, p.activeSackId));
  useEffect(() => setExp((s) => expandForActive(s, p.activeSackId)), [p.activeSackId]);
  const expanded = exp.open;
  const [search, setSearch] = useState('');
  const q = foldSearchText(search);
  const shown = q ? p.sacks.filter((s) => foldSearchText(s.sackNo).includes(q)) : p.sacks;

  // Önce aç/kapa (çuval `seen` olur), sonra aktifleştir → aktifleşme kullanıcının kararını ezmez.
  const press = (id: string) => {
    setExp((s) => toggleExpand(s, id));
    p.onActivate(id);
  };

  const header = <BodyHeader p={p} search={search} onSearch={setSearch} />;
  const refreshControl = usePullRefresh(p.refresh);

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
          extraData={{ expanded, active: p.activeSackId, weighing: p.weighingSackId, busy: p.weighBusy, connecting: p.weighConnectingId, selected: p.selected, rolls: p.rollSel }}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          refreshControl={refreshControl}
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
              weighBusy={p.weighBusy && p.weighConnectingId !== s.id}
              onWeigh={() => p.onWeigh(s)}
              onMenu={() => p.onMenu(s)}
              rollSelected={p.rollSel && p.rollSel.sackId === s.id ? p.rollSel.ids : NO_ROLLS}
              onToggleRoll={(rollId) => p.onToggleRoll(s, rollId)}
              onRollOps={() => p.onRollOps(s)}
              onClearRolls={p.onClearRolls}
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
  // flexGrow: boş partide de çek-bırak çalışsın.
  listContent: { flexGrow: 1, padding: spacing.sm, paddingBottom: spacing.xl },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  muted: { fontSize: typography.size.sm, color: colors.textMuted },
  // Yükseklik `lotStripModel`den (satır içi stil): seçim belirince/kaybolunca şerit (ve liste) kaymaz.
  strip: {
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stripSelecting: { borderColor: colors.brand },
  stripRow1: { height: STRIP_ROW1_H, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stripText: { flex: 1, fontSize: typography.size.sm, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  stripTextSel: { color: colors.brand },
  stripRow2: { height: STRIP_ROW2_H, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  stripSecondary: { fontSize: typography.size.xs, color: colors.textSecondary },
  stripLink: { height: STRIP_ROW1_H, justifyContent: 'center', paddingHorizontal: spacing.xs },
  stripLinkText: { fontSize: typography.size.sm, fontWeight: '700', color: colors.brand },
  destChip: { flexShrink: 0, borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2, backgroundColor: colors.info },
  destChipText: { fontSize: typography.size.xs, fontWeight: '700', color: colors.textOnDark },
  search: { marginBottom: spacing.sm },
  noteTouch: { borderRadius: radius.md, marginTop: -spacing.xs, marginBottom: spacing.sm },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 36, paddingHorizontal: spacing.md },
  noteText: { flex: 1, fontSize: typography.size.sm, color: colors.text, fontStyle: 'italic' },
  noteEmpty: { color: colors.textMuted },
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
