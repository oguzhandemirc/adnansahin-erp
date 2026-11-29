// =============================================================================
// KK1 — Makine + Sorun: TEK kompakt satır (yükseklik = bir düğme), çerçeve/başlık yok.
// =============================================================================
// [ikon düğmesi] [makine ruleti] [sorun tuşları → yatay kaydırma]
// • İkon düğmesi (yazısız, ≥ 64dp) bugünkü makine seçim kartını (`ModuleSheet`) açar.
// • Rulet (`MachineWheel`) yalnız makine adını yazar; dikey kaydır/savur, satıra oturur.
//   Seçim kayıttan sonra KALIR ve cihazda saklanır (`useKk1Source`).
// • Sorun türleri modalsız aç/kapa tuşları; HER ZAMAN tek satır, sığmazsa yatay kayar
//   (sağda devamı varsa ok görünür). Her kayıtta sıfırlanır (`sourceLink`).
// Renk `theme.sourceTones`: Makine MAVİ, Sorun KIRMIZI.
// =============================================================================
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import ModuleSheet, { moduleSheetWidth } from '../../../components/ModuleSheet';
import { colors, radius, sourceTones, spacing, typography, type SourceTone } from '../../../theme';
import MachineWheel, { WHEEL_HEIGHT } from './MachineWheel';
import { MAX_SOURCE_DEFECTS, toggleDefect } from './sourceLink';
import type { Kk1Source } from './useKk1Source';

const TILE_MIN = 150;
const TILE_GAP = spacing.sm;
/** Kart gövdesinin yatay iç boşluğu (ModuleSheet `bodyContent` paddingHorizontal × 2). */
const BODY_PAD = spacing.xxl * 2;
/** Satır yüksekliği = rulet = ikon düğmesi = sorun tuşu. */
export const SOURCE_ROW_H = WHEEL_HEIGHT;
/** Liste düğmesi kare: eldivenle rahat basılır. */
export const MACHINE_LIST_BTN_W = SOURCE_ROW_H;
/** Rulet genişliği: "TEZGÂH 40" / "Makinesiz" kesilmeden sığar. */
const WHEEL_W = 220;

function useTileWidth(): number {
  const { width } = useWindowDimensions();
  const inner = moduleSheetWidth(width) - BODY_PAD;
  const cols = Math.max(2, Math.floor((inner + TILE_GAP) / (TILE_MIN + TILE_GAP)));
  return Math.floor((inner - TILE_GAP * (cols - 1)) / cols);
}

function Tile({ label, selected, onPress, width, tone, testID }: {
  label: string; selected: boolean; onPress: () => void; width: number; tone: SourceTone; testID: string;
}) {
  const t = sourceTones[tone];
  return (
    <TouchableRipple
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[s.tile, { width }, selected && { backgroundColor: t.solidBg, borderColor: t.solidBg }]}
    >
      <View style={s.tileInner}>
        {selected && <Icon source="check-circle" size={22} color={t.solidText} />}
        <Text style={[s.tileText, selected && { color: t.solidText }]} numberOfLines={2}>{label}</Text>
      </View>
    </TouchableRipple>
  );
}

function MachineSheet({ source, visible, onClose, tileWidth }: {
  source: Kk1Source; visible: boolean; onClose: () => void; tileWidth: number;
}) {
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

function MachineGroup({ source, onOpenList }: { source: Kk1Source; onOpenList: () => void }) {
  const t = sourceTones.machine;
  const { state } = source;
  return (
    <View style={s.machineGroup}>
      <TouchableRipple
        onPress={onOpenList}
        testID="kk1-kaynak-makine"
        accessibilityRole="button"
        accessibilityLabel={state.machineId ? `Makine listesi, seçili ${state.machineLabel}` : 'Makine listesi'}
        accessibilityState={{ selected: !!state.machineId }}
        rippleColor="rgba(255,255,255,0.25)"
        style={[s.listBtn, { backgroundColor: t.solidBg }]}
      >
        <Icon source="factory" size={34} color={t.solidText} />
      </TouchableRipple>
      <MachineWheel machines={source.machines} value={state.machineId} onChange={source.setMachine} style={s.wheel} />
    </View>
  );
}

function DefectToggle({ label, on, disabled, onPress, testID }: {
  label: string; on: boolean; disabled: boolean; onPress: () => void; testID: string;
}) {
  const t = sourceTones.defect;
  return (
    <TouchableRipple
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Sorun: ${label}`}
      accessibilityState={{ selected: on, disabled }}
      rippleColor="rgba(185,28,28,0.18)"
      style={[
        s.toggle,
        on ? { backgroundColor: t.solidBg, borderColor: t.solidBg } : { backgroundColor: t.softBg, borderColor: t.border },
        disabled && s.toggleDisabled,
      ]}
    >
      <View style={s.toggleInner}>
        {/* Simge her iki durumda da çizilir: seçince tuş GENİŞLEMEZ, yandakiler kaymaz. */}
        <Icon source={on ? 'check-circle' : 'circle-outline'} size={24} color={on ? t.solidText : t.border} />
        <Text style={[s.toggleText, { color: on ? t.solidText : t.softText }]} numberOfLines={1}>{label}</Text>
      </View>
    </TouchableRipple>
  );
}

function DefectRow({ source }: { source: Kk1Source }) {
  const t = sourceTones.defect;
  const ids = source.state.defectTypeIds;
  const full = ids.length >= MAX_SOURCE_DEFECTS;
  const [boxW, setBoxW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const [x, setX] = useState(0);
  const more = contentW - boxW - x > 4;
  return (
    <View testID="kk1-kaynak-sorun" style={s.defectBox} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <ScrollView
        horizontal
        testID="kk1-sorun-kaydirma"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.defectContent}
        onContentSizeChange={(w) => setContentW(w)}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
      >
        {source.defects.map((d) => {
          const on = ids.includes(d.id);
          return (
            <DefectToggle
              key={d.id}
              testID={`kk1-sorun-tus-${d.id}`}
              label={d.name}
              on={on}
              disabled={full && !on}
              onPress={() => source.setDefects(toggleDefect(ids, d.id))}
            />
          );
        })}
      </ScrollView>
      {more && (
        <View pointerEvents="none" testID="kk1-sorun-devami" style={[s.moreHint, { backgroundColor: colors.appBg }]}>
          <Icon source="chevron-right" size={30} color={t.softText} />
        </View>
      )}
    </View>
  );
}

export default function SourcePickers({ source, onBeforeOpen }: { source: Kk1Source; onBeforeOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const tileWidth = useTileWidth();
  const { visibility } = source;
  if (!visibility.machine && !visibility.defect) return null;
  return (
    <View style={s.row}>
      {visibility.machine && (
        <MachineGroup source={source} onOpenList={() => { onBeforeOpen?.(); setOpen(true); }} />
      )}
      {visibility.defect && <DefectRow source={source} />}
      <MachineSheet source={source} visible={open} onClose={() => setOpen(false)} tileWidth={tileWidth} />
    </View>
  );
}

const s = StyleSheet.create({
  // Ebeveyn kaydırıcı kartlar arası `gap` veriyor — burada dış boşluk yok. Telefon dikeyde
  // sorun satırı (minWidth) sığmazsa makinenin altına sarar.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  machineGroup: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  listBtn: {
    width: MACHINE_LIST_BTN_W,
    height: SOURCE_ROW_H,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  wheel: { width: WHEEL_W },
  defectBox: { flex: 1, minWidth: 200, height: SOURCE_ROW_H, justifyContent: 'center' },
  defectContent: { gap: spacing.sm, alignItems: 'center', paddingRight: spacing.xxl },
  toggle: { height: SOURCE_ROW_H, borderRadius: radius.md, borderWidth: 2, justifyContent: 'center', paddingHorizontal: spacing.lg },
  toggleInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  toggleText: { fontSize: typography.size.xl, fontWeight: typography.weight.bold },
  toggleDisabled: { opacity: 0.4 },
  moreHint: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center' },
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
  tileText: { flexShrink: 1, fontSize: typography.size.lg, color: colors.text, fontWeight: typography.weight.semibold, textAlign: 'center' },
  footerLeft: { flex: 1, flexDirection: 'row' },
});
