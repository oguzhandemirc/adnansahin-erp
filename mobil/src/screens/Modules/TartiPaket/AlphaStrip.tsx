import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Text } from 'react-native-paper';
import * as Haptics from 'expo-haptics';
import { colors, palette, radius, typography } from '../../../theme';
import { letterAtOffset, stripLayout, type AlphaSection } from './alphaIndex';

// =============================================================================
// Sağ kenar ALFABE ŞERİDİ (rehber uygulamaları kalıbı): harfe dokun ya da parmağı şerit
// üstünde sürükle → liste o harfin ilk satırına ANİMASYONSUZ atlar; sürüklerken şeridin
// solunda büyük harf balonu, harf değişince hafif titreşim.
// Akıcılık: hareket olayı başına state YOK — parmak/harf ref'te; state yalnız harf
// değişince (balon). Harf sütunu `pointerEvents="none"`: dokunmanın hedefi hep şeridin
// kendisidir, `locationY` şeride göredir. Cevap verici bırakılmaz (`TerminationRequest`
// false) → liste kaydırması / çek-bırak yenileme sürüklemeyi devralamaz.
// =============================================================================

/** Şerit genişliği (dokunma hedefi; liste sağ boşluğu bu kadar ayrılır). */
export const ALPHA_STRIP_WIDTH = 36;
const MAX_CELL = 22;
const BUBBLE = 64;

interface Props {
  sections: readonly AlphaSection[];
  /** Listeyi `index`. satıra kaydır (animasyonsuz). */
  onJump: (index: number) => void;
}

export function AlphaStrip({ sections, onJump }: Props) {
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const layout = stripLayout(height, sections.length, MAX_CELL);

  // PanResponder bir kez kurulur; taze değerler ref'ten okunur.
  const live = useRef({ sections, onJump, layout, last: -1, pageTop: 0 });
  live.current.sections = sections;
  live.current.onJump = onJump;
  live.current.layout = layout;

  const pick = (y: number) => {
    const l = live.current;
    const idx = letterAtOffset(y, l.layout, l.sections.length);
    if (idx < 0 || idx === l.last) return;
    l.last = idx;
    setActive(idx);
    l.onJump(l.sections[idx].index);
    Haptics.selectionAsync().catch(() => undefined);
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e: GestureResponderEvent) => {
        // Şeridin ekrandaki üstü: sonraki hareketlerde y = pageY − pageTop (locationY hedef değişince kayabilir).
        live.current.pageTop = e.nativeEvent.pageY - e.nativeEvent.locationY;
        live.current.last = -1;
        pick(e.nativeEvent.locationY);
      },
      onPanResponderMove: (e: GestureResponderEvent) => pick(e.nativeEvent.pageY - live.current.pageTop),
      onPanResponderRelease: () => end(),
      onPanResponderTerminate: () => end(),
    }),
  ).current;

  function end() {
    live.current.last = -1;
    setActive(null);
  }

  const font = Math.max(9, Math.min(13, Math.floor(layout.cell * 0.72)));
  const bubbleTop = active == null ? 0 : layout.top + active * layout.cell + layout.cell / 2 - BUBBLE / 2;

  return (
    <>
      {active != null && sections[active] ? (
        <View pointerEvents="none" style={[styles.bubble, { top: Math.max(0, bubbleTop) }]}>
          <Text style={styles.bubbleText}>{sections[active].letter}</Text>
        </View>
      ) : null}
      <View
        style={styles.strip}
        onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}
        accessibilityLabel="Alfabe şeridi: harfe dokunun ya da parmağınızı kaydırın"
        testID="alpha-strip"
        {...pan.panHandlers}
      >
        <View pointerEvents="none" style={{ paddingTop: layout.top }}>
          {sections.map((s, i) => (
            <Text
              key={s.letter}
              style={[styles.letter, { height: layout.cell, lineHeight: layout.cell, fontSize: font }, i === active && styles.letterActive]}
            >
              {s.letter}
            </Text>
          ))}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', top: 0, bottom: 0, right: 0, width: ALPHA_STRIP_WIDTH },
  letter: { textAlign: 'center', fontWeight: typography.weight.bold, color: colors.brand },
  letterActive: { color: palette.white, backgroundColor: colors.brand, borderRadius: radius.sm },
  bubble: {
    position: 'absolute',
    right: ALPHA_STRIP_WIDTH + 12,
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: BUBBLE / 2,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  bubbleText: { color: palette.white, fontSize: 32, fontWeight: typography.weight.bold },
});
