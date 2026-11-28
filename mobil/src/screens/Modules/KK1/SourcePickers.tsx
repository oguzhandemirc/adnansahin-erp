// =============================================================================
// KK1 — "Makine" + "Sorun" çipleri ve seçim kartları (top kaynağı).
// =============================================================================
// Çip DOĞRUDAN kart açar (combobox yok). Kart `ModuleSheet`; gövde büyük dokunma hedefli
// ızgara (eldivenli kullanım, ≥56dp). Makine tek dokunuşla seçer ve kapanır; Sorun çoklu
// (en çok 5), "Tamam" ile kapanır. Görünürlük ve payload kararı `sourceLink.ts`te.
// =============================================================================
import React, { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import ModuleSheet, { moduleSheetWidth } from '../../../components/ModuleSheet';
import { colors, radius, spacing, typography } from '../../../theme';
import { MAX_SOURCE_DEFECTS, toggleDefect } from './sourceLink';
import type { Kk1Source } from './useKk1Source';

const TILE_MIN = 150;
const TILE_GAP = spacing.sm;
/** Kart gövdesinin yatay iç boşluğu (ModuleSheet `bodyContent` paddingHorizontal × 2). */
const BODY_PAD = spacing.xxl * 2;

function useTileWidth(): number {
  const { width } = useWindowDimensions();
  const inner = moduleSheetWidth(width) - BODY_PAD;
  const cols = Math.max(2, Math.floor((inner + TILE_GAP) / (TILE_MIN + TILE_GAP)));
  return Math.floor((inner - TILE_GAP * (cols - 1)) / cols);
}

function Tile({ label, selected, onPress, width, disabled }: {
  label: string; selected: boolean; onPress: () => void; width: number; disabled?: boolean;
}) {
  return (
    <TouchableRipple
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={[s.tile, { width }, selected && s.tileOn, disabled && s.tileDisabled]}
    >
      <Text style={[s.tileText, selected && s.tileTextOn]} numberOfLines={2}>{label}</Text>
    </TouchableRipple>
  );
}

function Chip({ icon, label, active, onPress }: { icon: string; label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableRipple onPress={onPress} accessibilityRole="button" style={[s.chip, active && s.chipOn]}>
      <View style={s.chipInner}>
        <Icon source={icon} size={22} color={active ? colors.brandDark : colors.textSecondary} />
        <Text style={[s.chipText, active && s.chipTextOn]} numberOfLines={1}>{label}</Text>
      </View>
    </TouchableRipple>
  );
}

type SheetProps = { source: Kk1Source; visible: boolean; onClose: () => void; tileWidth: number };

function MachineSheet({ source, visible, onClose, tileWidth }: SheetProps) {
  const { state } = source;
  return (
    <ModuleSheet
      visible={visible}
      onDismiss={onClose}
      title="Top hangi makineden çıktı?"
      subtitle="Seçim sonraki toplarda da kalır."
      footer={
        <>
          <View style={s.footerLeft}>
            <Button mode="text" disabled={!state.machineId} onPress={() => { source.setMachine(null); onClose(); }}>
              Seçimi kaldır
            </Button>
          </View>
          <Button mode="outlined" onPress={onClose}>Kapat</Button>
        </>
      }
    >
      <View style={s.grid}>
        {source.machines.map((m) => (
          <Tile
            key={m.id}
            label={m.name}
            width={tileWidth}
            selected={m.id === state.machineId}
            onPress={() => { source.setMachine(m.id); onClose(); }}
          />
        ))}
      </View>
    </ModuleSheet>
  );
}

function DefectSheet({ source, visible, onClose, tileWidth }: SheetProps) {
  const ids = source.state.defectTypeIds;
  const full = ids.length >= MAX_SOURCE_DEFECTS;
  return (
    <ModuleSheet
      visible={visible}
      onDismiss={onClose}
      title="Topun sorunu"
      subtitle={`En çok ${MAX_SOURCE_DEFECTS} seçim · ${ids.length} seçili · yalnız bu top için`}
      footer={
        <>
          <View style={s.footerLeft}>
            <Button mode="text" disabled={ids.length === 0} onPress={() => source.setDefects([])}>Temizle</Button>
          </View>
          <Button mode="contained" onPress={onClose}>Tamam</Button>
        </>
      }
    >
      <View style={s.grid}>
        {source.defects.map((d) => {
          const on = ids.includes(d.id);
          return (
            <Tile
              key={d.id}
              label={d.name}
              width={tileWidth}
              selected={on}
              disabled={full && !on}
              onPress={() => source.setDefects(toggleDefect(ids, d.id))}
            />
          );
        })}
      </View>
    </ModuleSheet>
  );
}

export default function SourcePickers({ source, onBeforeOpen }: { source: Kk1Source; onBeforeOpen?: () => void }) {
  const [open, setOpen] = useState<'machine' | 'defect' | null>(null);
  const tileWidth = useTileWidth();
  const { visibility, state } = source;
  if (!visibility.machine && !visibility.defect) return null;
  const openSheet = (k: 'machine' | 'defect') => {
    onBeforeOpen?.();
    setOpen(k);
  };
  const close = () => setOpen(null);
  const defectCount = state.defectTypeIds.length;

  return (
    <View style={s.row}>
      {visibility.machine && (
        <Chip
          icon="factory"
          label={state.machineId ? `Makine: ${state.machineLabel}` : 'Makine seç'}
          active={!!state.machineId}
          onPress={() => openSheet('machine')}
        />
      )}
      {visibility.defect && (
        <Chip
          icon="alert-circle-outline"
          label={defectCount > 0 ? `Sorun: ${defectCount}` : 'Sorun'}
          active={defectCount > 0}
          onPress={() => openSheet('defect')}
        />
      )}
      <MachineSheet source={source} visible={open === 'machine'} onClose={close} tileWidth={tileWidth} />
      <DefectSheet source={source} visible={open === 'defect'} onClose={close} tileWidth={tileWidth} />
    </View>
  );
}

const s = StyleSheet.create({
  // Ebeveyn kaydırıcı kartlar arası `gap` veriyor — burada dış boşluk yok.
  row: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    flex: 1,
    minHeight: 56,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  chipOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  chipInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chipText: { flexShrink: 1, fontSize: typography.size.base, color: colors.textSecondary, fontWeight: typography.weight.semibold },
  chipTextOn: { color: colors.brandDark },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
  tile: {
    minHeight: 64,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
  },
  tileOn: { borderColor: colors.brand, borderWidth: 2, backgroundColor: colors.brandContainer },
  tileDisabled: { opacity: 0.4 },
  tileText: { fontSize: typography.size.lg, color: colors.text, fontWeight: typography.weight.semibold, textAlign: 'center' },
  tileTextOn: { color: colors.brandDark },
  footerLeft: { flex: 1, flexDirection: 'row' },
});
