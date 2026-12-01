// Donanım okuyucu modunda OKUT/kamera düğmesinin yerine geçen bilgi bandı: ekran tuş okumasını zaten
// dinliyor, operatöre yalnız "tuşa bas" denir (dokunulacak bir şey yok).
import { palette } from '../theme/tokens';
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface Props {
  busy?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** Alt sabit menünün hemen üstündeki TEK SATIR şerit (kenarlıksız, tam genişlik). */
  compact?: boolean;
}

export default function HardwareTriggerHint({ busy = false, label = 'Okuyucu tuşuna basın', style, compact = false }: Props) {
  return (
    <View style={[compact ? styles.line : styles.band, style]} testID="hardware-trigger-hint" accessibilityRole="text">
      {busy ? (
        <ActivityIndicator size="small" color={palette.indigo[700]} />
      ) : (
        <MaterialCommunityIcons name="barcode-scan" size={compact ? 18 : 24} color={palette.indigo[700]} />
      )}
      <Text style={[styles.text, compact && styles.textCompact]} numberOfLines={compact ? 1 : undefined}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    minHeight: 56,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.indigo[200],
    backgroundColor: palette.indigo[50],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  line: {
    minHeight: 36,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.indigo[200],
    backgroundColor: palette.indigo[50],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  text: { color: palette.indigo[700], fontSize: 16, fontWeight: '700' },
  textCompact: { fontSize: 14, flexShrink: 1 },
});
