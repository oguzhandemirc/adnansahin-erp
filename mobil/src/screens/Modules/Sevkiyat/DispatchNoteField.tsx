import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { Button, Icon, Text, TextInput } from 'react-native-paper';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { sackDocsService } from '../../../services/sackDocs.service';
import { isWorkSessionLost } from '../../../services/api';
import { usePermissions } from '../../../hooks/usePermission';
import { colors, radius, spacing, typography } from '../../../theme';
import { DISPATCH_NOTE_MAX, dispatchNoteDraft, dispatchNoteMode, dispatchNoteSavedText } from './dispatchNote';

// =============================================================================
// Sevkiyat detayında "İrsaliye açıklaması" — masaüstü `DispatchNoteEditor` ikizi.
// Kararlar `dispatchNote.ts`te. Kaydedilen metin irsaliye basılırken canlı okunur
// (yeni sürüm doğmaz); "Sevk İrsaliyesi" düğmesi her basışta HTML'i tazeden çeker.
// =============================================================================

export function DispatchNoteField({ shipmentId }: { shipmentId: string }) {
  const { has } = usePermissions();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['dispatch-note', shipmentId],
    queryFn: () => sackDocsService.getDispatchNote(shipmentId),
    staleTime: 30_000,
  });
  const saved = q.data?.data?.dispatchNote ?? null;
  const [text, setText] = useState(saved ?? '');
  useEffect(() => {
    setText(saved ?? '');
  }, [saved]);
  const draft = dispatchNoteDraft(text, saved);
  const mode = dispatchNoteMode({ has, saved });

  const mut = useMutation({
    mutationFn: (value: string | null) => sackDocsService.setDispatchNote(shipmentId, value),
    onSuccess: (_res, value) => {
      Keyboard.dismiss();
      Toast.show({ type: 'success', text1: dispatchNoteSavedText(value) });
      void qc.invalidateQueries({ queryKey: ['dispatch-note', shipmentId] });
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Açıklama kaydedilemedi', text2: e.message, visibilityTime: 6000 });
    },
  });

  if (mode === 'hidden') return null;
  return (
    <View style={styles.box} testID="dispatch-note">
      <View style={styles.titleRow}>
        <Icon source="text-box-outline" size={16} color={colors.textSecondary} />
        <Text style={styles.title}>İrsaliye açıklaması</Text>
      </View>
      {mode === 'readonly' ? (
        <Text style={styles.value}>{saved}</Text>
      ) : (
        <>
          <TextInput
            mode="outlined"
            dense
            multiline
            numberOfLines={2}
            value={text}
            onChangeText={setText}
            maxLength={DISPATCH_NOTE_MAX}
            disabled={q.isLoading || mut.isPending}
            placeholder="Opsiyonel — kaydedilir, irsaliyeye basılır…"
            style={styles.input}
            accessibilityLabel="İrsaliye açıklaması"
            testID="dispatch-note-input"
          />
          <View style={styles.footRow}>
            <Text style={styles.help}>Sürüm doğurmaz · {text.length}/{DISPATCH_NOTE_MAX}</Text>
            <Button
              mode={draft.dirty ? 'contained' : 'contained-tonal'}
              onPress={() => mut.mutate(draft.value)}
              disabled={!draft.dirty || mut.isPending}
              loading={mut.isPending}
              contentStyle={styles.btn}
              testID="dispatch-note-save"
            >
              Kaydet
            </Button>
          </View>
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
  input: { marginTop: spacing.xs },
  footRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  help: { flex: 1, fontSize: typography.size.xs, color: colors.textMuted },
  btn: { minHeight: 48 },
});
