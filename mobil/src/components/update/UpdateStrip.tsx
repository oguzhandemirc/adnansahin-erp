// Güncelleme şeridi — her ekranın ÜSTÜNDE, akışta (mutlak değil): içerik onun altına itilir,
// hiçbir başlığı/alt çubuğu örtmez. Aptal bileşen: yalnız prop'larla çizilir (önizleme dahil).
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import Pulse from '../motion/Pulse';
import { colors } from '../../theme/tokens';

/** Nabız döngüsü (gidiş + dönüş) — şerit ve kart aynı ritimde. */
export const UPDATE_PULSE_MS = 1400;

export interface UpdateStripProps {
  text: string;
  /** Boş/undefined → tuş yok. */
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'play' | 'politika';
  /** Durum çubuğu + yan güvenli alan; şerit onların İÇİNDE çizer. */
  insets: { top: number; left: number; right: number };
}

export default function UpdateStrip({ text, actionLabel, onAction, tone = 'play', insets }: UpdateStripProps) {
  return (
    <View
      testID="guncelleme-seridi"
      accessibilityRole="alert"
      accessibilityLabel={text}
      style={[
        styles.strip,
        tone === 'politika' && styles.politika,
        { paddingTop: insets.top, paddingLeft: insets.left + 12, paddingRight: insets.right + 8 },
      ]}
    >
      <View style={styles.row}>
        <Pulse color={colors.textOnDark} size={10} periodMs={UPDATE_PULSE_MS} />
        <Text style={styles.text} numberOfLines={1}>
          {text}
        </Text>
        {actionLabel && onAction ? (
          <Pressable
            testID="guncelleme-seridi-tus"
            accessibilityRole="button"
            onPress={onAction}
            hitSlop={8}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText} numberOfLines={1}>
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { backgroundColor: colors.brand },
  politika: { backgroundColor: colors.warningDark },
  row: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  text: { flex: 1, minWidth: 0, color: colors.textOnDark, fontSize: 14, fontWeight: '700' },
  button: {
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.textOnDark,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  pressed: { backgroundColor: colors.brandDark },
  buttonText: { color: colors.textOnDark, fontSize: 13, fontWeight: '800' },
});
