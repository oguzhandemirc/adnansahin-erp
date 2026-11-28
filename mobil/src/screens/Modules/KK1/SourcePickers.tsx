// =============================================================================
// KK1 — "Makine" + "Sorun" çipleri ve seçim kartları (top kaynağı).
// =============================================================================
// Çip DOĞRUDAN kart açar (combobox yok). Kart `ModuleSheet`; gövde büyük dokunma hedefli
// ızgara (eldivenli kullanım, ≥56dp). Makine tek dokunuşla seçer ve kapanır; Sorun çoklu
// (en çok 5), "Tamam" ile kapanır. Görünürlük ve payload kararı `sourceLink.ts`te.
// Renk kimliği `theme.sourceTones`: Makine MAVİ, Sorun AMBER; düğme ve seçili karo aynı tonda.
// =============================================================================
import React, { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import ModuleSheet, { moduleSheetWidth } from '../../../components/ModuleSheet';
import { colors, radius, sourceTones, spacing, typography, type SourceTone } from '../../../theme';
import { MAX_SOURCE_DEFECTS, toggleDefect } from './sourceLink';
import type { Kk1Source } from './useKk1Source';

/** Düğme taban genişliği: iki düğme + boşluk bu eşiğin altında kalan satırda alt alta düşer. */
const CHIP_BASIS = 260;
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

function Tile({ label, selected, onPress, width, disabled, tone, testID }: {
  label: string; selected: boolean; onPress: () => void; width: number; disabled?: boolean; tone: SourceTone; testID: string;
}) {
  const t = sourceTones[tone];
  return (
    <TouchableRipple
      onPress={onPress}
      testID={testID}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={[
        s.tile,
        { width },
        selected && { backgroundColor: t.solidBg, borderColor: t.solidBg },
        disabled && s.tileDisabled,
      ]}
    >
      <View style={s.tileInner}>
        {selected && <Icon source="check-circle" size={22} color={t.solidText} />}
        <Text style={[s.tileText, selected && { color: t.solidText }]} numberOfLines={2}>{label}</Text>
      </View>
    </TouchableRipple>
  );
}

/**
 * Top kaynağı düğmesi. Seçilmemiş: açık renkli zemin + 2dp renkli kenar + renkli kalın yazı
 * (davet eder); seçilmiş: dolu koyu zemin + beyaz yazı. Sağdaki ok kartın açıldığını söyler.
 */
function Chip({ tone, icon, label, detail, active, onPress, testID }: {
  tone: SourceTone; icon: string; label: string; detail?: string; active: boolean; onPress: () => void; testID: string;
}) {
  const t = sourceTones[tone];
  const fg = active ? t.solidText : t.softText;
  return (
    <TouchableRipple
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={[s.chip, { borderColor: active ? t.solidBg : t.border, backgroundColor: active ? t.solidBg : t.softBg }]}
    >
      <View style={s.chipInner}>
        <Icon source={icon} size={28} color={fg} />
        <View style={s.chipTexts}>
          <Text style={[s.chipText, { color: fg }]} numberOfLines={2}>{label}</Text>
          {detail ? <Text style={[s.chipDetail, { color: fg }]} numberOfLines={1}>{detail}</Text> : null}
        </View>
        <Icon source="chevron-down" size={26} color={fg} />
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
            testID={`kk1-makine-karo-${m.id}`}
            label={m.name}
            tone="machine"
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
              testID={`kk1-sorun-karo-${d.id}`}
              label={d.name}
              tone="defect"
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
  const defectNames = source.defects
    .filter((d) => state.defectTypeIds.includes(d.id))
    .map((d) => d.name)
    .join(', ');

  return (
    <View style={s.row}>
      {visibility.machine && (
        <Chip
          tone="machine"
          testID="kk1-kaynak-makine"
          icon="factory"
          label={state.machineId ? `Makine: ${state.machineLabel}` : 'Makine seç'}
          active={!!state.machineId}
          onPress={() => openSheet('machine')}
        />
      )}
      {visibility.defect && (
        <Chip
          tone="defect"
          testID="kk1-kaynak-sorun"
          icon={defectCount > 0 ? 'alert-circle' : 'alert-circle-outline'}
          label={defectCount > 0 ? `Sorun: ${defectCount}` : 'Sorun işaretle'}
          detail={defectCount > 0 && defectNames ? defectNames : undefined}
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
  // Sar: iki düğme yan yana sığmazsa (telefon dikey) alt alta düşer; flexBasis eşiği.
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: CHIP_BASIS,
    minHeight: 64,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chipInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  chipTexts: { flex: 1, minWidth: 0 },
  chipText: { fontSize: typography.size.lg, fontWeight: typography.weight.bold },
  chipDetail: { fontSize: typography.size.sm, fontWeight: typography.weight.semibold, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
  tile: {
    minHeight: 64,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
  },
  tileInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  tileDisabled: { opacity: 0.4 },
  tileText: { flexShrink: 1, fontSize: typography.size.lg, color: colors.text, fontWeight: typography.weight.semibold, textAlign: 'center' },
  footerLeft: { flex: 1, flexDirection: 'row' },
});
