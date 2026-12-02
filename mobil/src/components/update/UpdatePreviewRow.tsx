// YALNIZ geliştirme derlemesi: Ayarlar → Güncelleme'de "Önizleme" satırı. Emülatör Play'den
// kurulmadığı için gerçek yol susar; bu satır şerit + ana menü kartı + geri sayımı sahte
// durumlarla sırayla gösterir (var → iniyor %40 → indi + sayım → işiniz bitince → kapalı).
// Gerçek Play çağrısı YAPMAZ; yayın derlemesinde (`__DEV__` false) hiç çizilmez.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useUpdateUi } from './updateUiContext';
import { PREVIEW_STEPS } from '../../services/playUpdateBanner';
import { colors, radius, spacing } from '../../theme/tokens';

const STEP_LABELS = ['Yeni sürüm var', 'İniyor %40', 'İndi + geri sayım', 'Hazır, iş ortası'];

export default function UpdatePreviewRow() {
  const ui = useUpdateUi();
  if (!__DEV__) return null;
  const step = ui.previewStep;
  const nextLabel = step === null ? STEP_LABELS[0] : step + 1 < PREVIEW_STEPS.length ? STEP_LABELS[step + 1] : 'Kapat';
  return (
    <View testID="guncelleme-onizleme" style={styles.row}>
      <View style={styles.texts}>
        <Text style={styles.title}>Önizleme (yalnız geliştirme)</Text>
        <Text style={styles.sub}>
          {step === null ? 'Kapalı' : `Gösterilen: ${STEP_LABELS[step]}`} · Play çağrısı yapılmaz
        </Text>
      </View>
      <Pressable
        testID="guncelleme-onizleme-tus"
        accessibilityRole="button"
        onPress={ui.nextPreview}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>{nextLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.warningDark,
  },
  texts: { flex: 1, minWidth: 0 },
  title: { color: colors.warningText, fontSize: 14, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  button: { backgroundColor: colors.warningDark, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 8 },
  pressed: { opacity: 0.8 },
  buttonText: { color: colors.textOnDark, fontSize: 13, fontWeight: '800' },
});
