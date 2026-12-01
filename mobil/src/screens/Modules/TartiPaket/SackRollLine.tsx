import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { colors, typography } from '../../../theme';
import type { PoolSackRoll } from '../../../services/packing.service';
import { rollLineParts } from './rollLine';

/**
 * Çuval içindeki topun iki satırlık metni (parti görünümü + eski Paketleme görünümü ortak).
 * 1. satır: ad · renk (uzunsa kırpılır) + ölçü (uzunluk · en, kırpılmaz, sağda);
 * 2. satır: top kodu (+ biliniyorsa kalite).
 */
export function SackRollLine({ roll, quality }: { roll: PoolSackRoll; quality?: string | null }) {
  const p = rollLineParts(roll, quality);
  return (
    <View style={styles.flex} testID={`sack-roll-line-${roll.id}`}>
      <View style={styles.top}>
        <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
          {p.title}
        </Text>
        <Text style={styles.measure} numberOfLines={1}>
          {' · '}
          {p.measure}
        </Text>
      </View>
      <Text style={styles.code} numberOfLines={1}>
        {p.second}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'baseline' },
  title: { flexShrink: 1, fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  measure: { flexShrink: 0, fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  code: { fontFamily: 'monospace', fontSize: typography.size.xs, color: colors.textMuted, marginTop: 1 },
});
