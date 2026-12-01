import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { Button, Icon, Text, TextInput } from 'react-native-paper';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { packingService } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { useShipmentManualSackCountEnabled } from '../../../hooks/useFeatureFlags';
import { usePermissions } from '../../../hooks/usePermission';
import { colors, radius, spacing, typography } from '../../../theme';
import { manualSackCountDraft, manualSackCountMode, manualSackCountSavedText, manualSackCountSummary } from './manualSackCount';

// =============================================================================
// Sevkiyat detayında "Araca yüklenen çuval adedi" — masaüstü `ManualSackCountEditor`
// ikizi. Kararlar `manualSackCount.ts`te (bayrak kapalı → hiç çizilmez; yetkisiz →
// salt-okunur; durum kilidi yok). Boş bırakmak beyanı kaldırır.
// =============================================================================

export function ManualSackCountField({ shipmentId, systemCount, value }: { shipmentId: string; systemCount: number; value: number | null }) {
  const enabled = useShipmentManualSackCountEnabled();
  const { has } = usePermissions();
  const mode = manualSackCountMode({ flagEnabled: enabled, has });
  const qc = useQueryClient();
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setText(value == null ? '' : String(value));
  }, [value]);
  const draft = manualSackCountDraft(text, value);

  const mut = useMutation({
    mutationFn: (next: number | null) => packingService.setManualSackCount(shipmentId, next),
    onSuccess: (_res, next) => {
      Keyboard.dismiss();
      Toast.show({ type: 'success', text1: manualSackCountSavedText(next) });
      void qc.invalidateQueries({ queryKey: ['shipment', shipmentId] });
      void qc.invalidateQueries({ queryKey: ['shipments'] });
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Çuval adedi kaydedilemedi', text2: e.message, visibilityTime: 6000 });
    },
  });

  if (mode === 'hidden') return null;

  return (
    <View style={styles.box} testID="manual-sack-count">
      <View style={styles.titleRow}>
        <Icon source="package-variant" size={16} color={colors.textSecondary} />
        <Text style={styles.title}>Araca yüklenen çuval adedi</Text>
      </View>
      {mode === 'readonly' ? (
        <Text style={styles.value}>{manualSackCountSummary(value, systemCount)}</Text>
      ) : (
        <>
          <View style={styles.editRow}>
            <TextInput
              mode="outlined"
              dense
              keyboardType="number-pad"
              value={text}
              onChangeText={(t) => setText(t.replace(/[^0-9]/g, ''))}
              placeholder={String(systemCount)}
              maxLength={4}
              style={styles.input}
              error={draft.invalid}
              accessibilityLabel="Araca yüklenen çuval adedi"
              testID="manual-sack-count-input"
            />
            <Text style={styles.system}>sistemde {systemCount} kayıt</Text>
            <Button
              mode="contained-tonal"
              compact
              onPress={() => mut.mutate(draft.value)}
              disabled={!draft.dirty || mut.isPending}
              loading={mut.isPending}
              testID="manual-sack-count-save"
            >
              Kaydet
            </Button>
          </View>
          {draft.invalid ? (
            <Text style={styles.error}>1 ile 9999 arasında bir sayı girin.</Text>
          ) : (
            <Text style={styles.help}>Boş bırakılırsa belgede yalnız sistemin saydığı rakam çıkar.</Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  value: { fontSize: typography.size.sm, color: colors.textSecondary, marginTop: spacing.xs },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  input: { width: 96 },
  system: { flex: 1, fontSize: typography.size.xs, color: colors.textSecondary },
  help: { fontSize: typography.size.xs, color: colors.textMuted, marginTop: spacing.xs },
  error: { fontSize: typography.size.xs, color: colors.danger, marginTop: spacing.xs },
});
