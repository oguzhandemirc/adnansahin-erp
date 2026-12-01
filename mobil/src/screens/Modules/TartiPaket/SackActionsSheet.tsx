import React from 'react';
import { View, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { Surface, Text, TouchableRipple, Icon, Button } from 'react-native-paper';
import AppModal from '../../../components/AppModal';
import { moduleSheetWidth } from '../../../components/ModuleSheet';
import { colors, spacing, radius } from '../../../theme';

// =============================================================================
// Çuval ⋮ (taşan aksiyonlar) sheet'i — parti ⋮ ve seçim "İşlemler" de aynı bileşen.
//
// Çuval kartında yalnız SIK kullanılan iki şey durur: çuvala dokun (aktif yap) +
// ⚖ tek dokunuş tart. Geri kalan her şey buraya toplanır — "ortalıkta durmasın"
// ilkesi. Elle kg girişi bilinçli olarak BURADA: kantar varken kimse elle
// girmemeli, ama kantar bozulduğunda yol kapanmamalı.
//
// GENİŞLİK SABİT (saha 2026-12-01): sheet içeriğe göre büzülürse kısa başlıkta
// ("MS-2025") maddeler "Çuv alları" diye kırılıyordu. Genişlik pencereden gelir
// (`sackActionsSheetWidth`: %92, ekran−32, tavan 520) — başlıktan bağımsız.
// Madde çoksa liste kayar, "Kapat" sabit kalır.
//
// Satır yüksekliği 56dp (mobil/CLAUDE.md dokunma hedefi) — fabrika eldiveni.
// =============================================================================

export interface SackAction {
  key: string;
  icon: string;
  label: string;
  /** Satırın altındaki küçük açıklama (opsiyonel; pasif maddede pasiflik nedeni). */
  hint?: string;
  danger?: boolean;
  /** Pasif madde: çizilir ama dokunulmaz — `hint` nedenini söyler (masaüstü pasif düğme + title ikizi). */
  disabled?: boolean;
  onPress: () => void;
}

/** Saf: pencere genişliği → sheet genişliği (ModuleSheet "sm" kuralı: min(%92, 520, ekran−32)). */
export function sackActionsSheetWidth(windowWidth: number): number {
  return moduleSheetWidth(windowWidth, 'sm');
}

interface Props {
  /** null → kapalı. */
  target: { id: string; label: string } | null;
  actions: SackAction[];
  onDismiss: () => void;
}

export default function SackActionsSheet({ target, actions, onDismiss }: Props) {
  const { width, height } = useWindowDimensions();
  return (
    <AppModal
      visible={target !== null}
      onDismiss={onDismiss}
      position="bottom"
      contentStyle={[styles.wrap, { width: sackActionsSheetWidth(width) }]}
    >
      <Surface style={[styles.sheet, { maxHeight: Math.round(height * 0.85) }]} elevation={4} testID="sack-actions-sheet">
        <Text variant="titleMedium" style={styles.title} numberOfLines={2}>
          {target?.label}
        </Text>

        <ScrollView style={styles.list}>
          {actions.map((a) => (
            <TouchableRipple
              key={a.key}
              disabled={a.disabled}
              onPress={() => {
                onDismiss();
                a.onPress();
              }}
              style={styles.row}
              accessibilityRole="button"
              accessibilityState={{ disabled: !!a.disabled }}
              testID={`sack-action-${a.key}`}
            >
              <View style={[styles.rowInner, a.disabled && styles.rowDisabled]}>
                <Icon source={a.icon} size={22} color={a.danger ? colors.danger : colors.textSecondary} />
                <View style={styles.flex}>
                  <Text style={[styles.rowLabel, a.danger && { color: colors.danger }]}>{a.label}</Text>
                  {a.hint ? <Text style={styles.rowHint}>{a.hint}</Text> : null}
                </View>
              </View>
            </TouchableRipple>
          ))}
        </ScrollView>

        <Button onPress={onDismiss} style={styles.close}>
          Kapat
        </Button>
      </Surface>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { alignSelf: 'center', marginBottom: spacing.md },
  sheet: { width: '100%', borderRadius: radius.lg, padding: spacing.md, backgroundColor: colors.surface },
  title: { fontWeight: '700', color: colors.text, paddingHorizontal: spacing.sm, marginBottom: spacing.xs },
  list: { flexGrow: 0 },
  // 56dp dokunma hedefi — fabrika ortamı.
  row: { borderRadius: radius.md, minHeight: 56, justifyContent: 'center' },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  rowDisabled: { opacity: 0.45 },
  rowLabel: { color: colors.text, fontSize: 16, fontWeight: '600' },
  rowHint: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  close: { marginTop: spacing.xs },
});
