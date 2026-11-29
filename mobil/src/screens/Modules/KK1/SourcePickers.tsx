// =============================================================================
// KK1 — Makine + Sorun: TEK kompakt satır (yükseklik = bir düğme), çerçeve/başlık yok.
// =============================================================================
// [makine ruleti] [sorun tuşları — tam üç sığar, fazlası yatay kayar]
// • Rulet (`MachineWheel`) yalnız makine adını yazar (dolu mavi, beyaz yazı); DOKUNUNCA
//   makine seçim kartı (`ModuleSheet`) açılır, dikey kaydırınca/savurunca döner ve oturur.
//   Ayrı liste düğmesi YOK (2026-11-30 kullanıcı kararı). Seçim kayıttan sonra KALIR ve
//   cihazda saklanır (`useKk1Source`).
// • Sorun türleri modalsız aç/kapa tuşları; HER ZAMAN tek satır. Kalan genişliğe TAM ÜÇ tuş
//   sığar; 3'ten fazla tür varsa 4. ve sonrası yatay kaydırmayla gelir (yalnız o zaman sağda
//   ok). Her kayıtta sıfırlanır (`sourceLink`).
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
/** Satır yüksekliği = rulet = sorun tuşu. */
export const SOURCE_ROW_H = WHEEL_HEIGHT;
/** Rulet genişliği: "TEZGÂH 40" / "Makinesiz" kesilmeden sığar. */
const WHEEL_W = 240;
/** Ekranda aynı anda görünen sorun tuşu sayısı. */
export const VISIBLE_DEFECTS = 3;
const DEFECT_GAP = spacing.sm;
/** 3'ten fazla türde sağda ok için ayrılan şerit (tuşların ÜSTÜNE binmez). */
const MORE_W = 36;

/**
 * Sorun tuşu genişliği: kalan genişliğe TAM üç tuş. Fazla tür varsa ok şeridi düşülür.
 * Ölçüm yokken (ilk çizim) undefined → içerik genişliği.
 */
export function defectTileWidth(boxW: number, count: number): number | undefined {
  if (boxW <= 0) return undefined;
  const usable = boxW - (count > VISIBLE_DEFECTS ? MORE_W : 0);
  return Math.floor((usable - DEFECT_GAP * (VISIBLE_DEFECTS - 1)) / VISIBLE_DEFECTS);
}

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

function DefectToggle({ label, on, disabled, onPress, testID, width }: {
  label: string; on: boolean; disabled: boolean; onPress: () => void; testID: string; width?: number;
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
        width !== undefined && { width },
        on ? { backgroundColor: t.solidBg, borderColor: t.solidBg } : { backgroundColor: t.softBg, borderColor: t.border },
        disabled && s.toggleDisabled,
      ]}
    >
      <View style={s.toggleInner}>
        {/* Simge her iki durumda da çizilir: seçince tuş GENİŞLEMEZ, yandakiler kaymaz. */}
        <Icon source={on ? 'check-circle' : 'circle-outline'} size={24} color={on ? t.solidText : t.border} />
        <Text
          style={[s.toggleText, { color: on ? t.solidText : t.softText }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {label}
        </Text>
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
  const many = source.defects.length > VISIBLE_DEFECTS;
  const tileW = defectTileWidth(boxW, source.defects.length);
  const more = many && contentW - (boxW - MORE_W) - x > 4;
  return (
    <View testID="kk1-kaynak-sorun" style={s.defectBox} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <ScrollView
        horizontal
        testID="kk1-sorun-kaydirma"
        scrollEnabled={many}
        style={many ? { marginRight: MORE_W } : undefined}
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
              width={tileW}
              disabled={full && !on}
              onPress={() => source.setDefects(toggleDefect(ids, d.id))}
            />
          );
        })}
      </ScrollView>
      {more && (
        <View pointerEvents="none" testID="kk1-sorun-devami" style={s.moreHint}>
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
        <MachineWheel
          machines={source.machines}
          value={source.state.machineId}
          onChange={source.setMachine}
          onPress={() => { onBeforeOpen?.(); setOpen(true); }}
          style={s.wheel}
        />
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
  wheel: { width: WHEEL_W },
  defectBox: { flex: 1, minWidth: 200, height: SOURCE_ROW_H, justifyContent: 'center' },
  defectContent: { gap: DEFECT_GAP, alignItems: 'center' },
  toggle: { height: SOURCE_ROW_H, borderRadius: radius.md, borderWidth: 2, justifyContent: 'center', paddingHorizontal: spacing.sm },
  toggleInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  toggleText: { flexShrink: 1, fontSize: typography.size.xl, fontWeight: typography.weight.bold },
  toggleDisabled: { opacity: 0.4 },
  moreHint: { position: 'absolute', right: 0, top: 0, bottom: 0, width: MORE_W, alignItems: 'center', justifyContent: 'center' },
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
