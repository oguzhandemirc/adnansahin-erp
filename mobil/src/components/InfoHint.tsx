import React, { useState, type ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, Icon, TouchableRipple } from 'react-native-paper';

import { spacing } from '../theme';

/**
 * Kısa satır + ⓘ — dokununca ayrıntı satırın altında açılır, tekrar dokununca kapanır.
 * Sade ekran kuralı (2026-12-03): uzun açıklama ekranda paragraf olarak durmaz;
 * tablette hover yok, ayrıntı ⓘ'ye dokunarak açılır. Ayrıntı erişilebilir ipucu
 * olarak da taşınır (ekran okuyucu + test).
 */
export function InfoHint({
  hint,
  color,
  children,
  testID,
}: {
  /** ⓘ'ye dokununca açılan ayrıntı. */
  hint: string;
  /** İkon ve ayrıntı metninin rengi (çevreleyen kutunun metin rengi). */
  color: string;
  /** Ekranda her zaman görünen kısa satır. */
  children: ReactNode;
  testID?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.row}>
        <View style={styles.content}>{children}</View>
        <TouchableRipple
          borderless
          onPress={() => setOpen((o) => !o)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Ayrıntı"
          accessibilityHint={hint}
          accessibilityState={{ expanded: open }}
          testID={testID ? `${testID}-info` : undefined}
        >
          <Icon source={open ? 'information' : 'information-outline'} size={18} color={color} />
        </TouchableRipple>
      </View>
      {open && <Text style={[styles.hint, { color }]}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minWidth: 0, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  content: { flex: 1, minWidth: 0 },
  hint: { fontSize: 12, lineHeight: 17, opacity: 0.85 },
});
