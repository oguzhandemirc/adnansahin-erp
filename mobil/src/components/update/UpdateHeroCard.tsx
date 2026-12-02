// Ana menüdeki büyük güncelleme kartı — karoların üstünde tam genişlik, tek büyük tuş.
// Aptal bileşen: metinler `bannerView`den gelir (önizleme aynı yoldan çizer).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import Pulse from '../motion/Pulse';
import { UPDATE_PULSE_MS } from './UpdateStrip';
import type { BannerView } from '../../services/playUpdateBanner';
import { colors, radius, spacing } from '../../theme/tokens';

export interface UpdateHeroCardProps {
  view: BannerView;
  onAction?: () => void;
  /** Dar ekran (telefon/el terminali): dikey yerleşim. */
  compact?: boolean;
}

export default function UpdateHeroCard({ view, onAction, compact = false }: UpdateHeroCardProps) {
  const disabled = view.action === null || !onAction;
  return (
    <View testID="guncelleme-karti" style={[styles.card, compact && styles.cardCompact]}>
      <View style={[styles.head, compact && styles.headCompact]}>
        <View style={styles.iconBox}>
          <MaterialCommunityIcons name="cellphone-arrow-down" size={compact ? 30 : 36} color={colors.textOnDark} />
        </View>
        <View style={styles.texts}>
          <View style={styles.titleRow}>
            <Pulse color={colors.textOnDark} size={12} periodMs={UPDATE_PULSE_MS} />
            <Text style={styles.title}>{view.action === 'yeniden-baslat' ? 'Yeni sürüm hazır' : 'Yeni sürüm var'}</Text>
          </View>
          <Text style={styles.detail}>{view.detail}</Text>
        </View>
      </View>
      <Button
        testID="guncelleme-karti-tus"
        mode="contained"
        buttonColor={colors.surface}
        textColor={colors.brandDark}
        disabled={disabled}
        onPress={onAction}
        style={[styles.button, compact && styles.buttonCompact]}
        contentStyle={styles.buttonContent}
        labelStyle={styles.buttonLabel}
      >
        {view.cardLabel}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.brand,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  cardCompact: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.md, padding: spacing.md },
  head: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Dikey yerleşimde flex:1 başlığın yüksekliğini SIFIRA indirir (metin kaybolur, tuş üstüne biner).
  headCompact: { flex: 0 },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.brandDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.textOnDark, fontSize: 20, fontWeight: '800' },
  detail: { color: colors.brandContainer, fontSize: 14 },
  button: { borderRadius: radius.md, minWidth: 220 },
  buttonCompact: { minWidth: 0 },
  buttonContent: { height: 52 },
  buttonLabel: { fontSize: 17, fontWeight: '800' },
});
