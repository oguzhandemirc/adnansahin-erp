import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, typography } from '../../../theme';
import { PreviewHeader, PreviewSackItem, SackContentSheet } from './SevkOnizlemeParts';
import type { PreviewSackRow } from './sevkOnizleme';
import type { SevkKurState } from './useSevkKur';

// =============================================================================
// SEVKİYAT ÖNİZLEME ADIMI (Kur ekranının ikinci sayfası; modal değil, tam sayfa). "Sevk Et"
// buraya getirir, gönderim YALNIZ buradaki "Onayla ve Sevk Et"tir. Yüzlerce çuval olabilir:
// liste sanal (FlashList), satırlar sabit yükseklik + memo, içerik yalnız dokununca açılır.
// Sayıların otoritesi sunucu önizlemesi; model `useSevkKur` içinde bir kez kurulur.
// =============================================================================

function Footer({ s }: { s: SevkKurState }) {
  const insets = useSafeAreaInsets();
  const done = s.postWarnings.length > 0;
  return (
    <View style={[styles.footer, { paddingBottom: spacing.sm + insets.bottom }]}>
      {!s.gate.enabled && s.gate.reason && !done ? <Text style={styles.reason}>{s.gate.reason}</Text> : null}
      {done ? (
        <Button mode="contained" icon="check" onPress={s.close} contentStyle={styles.btnContent} testID="sevk-kur-close">
          Kapat
        </Button>
      ) : (
        <View style={styles.row}>
          <Button mode="outlined" onPress={s.cancel} disabled={s.pending} contentStyle={styles.btnContent} style={styles.back} testID="sevk-onizleme-back">
            Geri
          </Button>
          <Button
            mode="contained"
            icon="truck-fast"
            buttonColor={colors.successDark}
            disabled={!s.gate.enabled || !s.previewReady}
            loading={s.pending}
            onPress={s.submit}
            contentStyle={styles.btnContent}
            style={styles.confirm}
            testID="sevk-kur-submit"
          >
            {s.pending ? 'İşleniyor…' : 'Onayla ve Sevk Et'}
          </Button>
        </View>
      )}
    </View>
  );
}

function PreviewError({ s }: { s: SevkKurState }) {
  return (
    <View style={styles.center}>
      <Text style={styles.muted}>Önizleme alınamadı{s.preview.error ? `: ${s.preview.error.message}` : '.'}</Text>
      <Button mode="contained-tonal" icon="refresh" onPress={s.retryPreview}>
        Yeniden dene
      </Button>
    </View>
  );
}

export function OnizlemeStep({ s }: { s: SevkKurState }) {
  const [open, setOpen] = useState<PreviewSackRow | null>(null);
  const onOpen = useCallback((row: PreviewSackRow) => setOpen(row), []);
  const { model } = s;
  const body = s.preview.isLoading ? (
    <ActivityIndicator style={styles.loading} />
  ) : !s.preview.data ? (
    <PreviewError s={s} />
  ) : (
    <FlashList
      data={model.rows}
      keyExtractor={(r) => r.id}
      renderItem={({ item }) => <PreviewSackItem row={item} onOpen={onOpen} />}
      ListHeaderComponent={<PreviewHeader totals={model.totals} lines={model.lines} notes={model.notes.notes} more={model.notes.more} />}
      contentContainerStyle={styles.content}
    />
  );
  return (
    <>
      <View style={styles.root} testID="sevk-onizleme">
        {body}
      </View>
      {s.postWarnings.length > 0 && (
        <View style={styles.post} testID="sevk-kur-post-warnings">
          <Text style={styles.postTitle}>Sevkiyat kuruldu — dikkat</Text>
          {s.postWarnings.map((w) => (
            <Text key={w} style={styles.postText}>
              • {w}
            </Text>
          ))}
        </View>
      )}
      <Footer s={s} />
      <SackContentSheet row={open} local={open ? s.poolById.get(open.id) : undefined} onDismiss={() => setOpen(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xl },
  loading: { marginTop: spacing.xxl },
  center: { alignItems: 'center', gap: spacing.md, padding: spacing.xl },
  muted: { fontSize: typography.size.sm, color: colors.textMuted, textAlign: 'center' },
  post: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.warningContainer },
  postTitle: { fontSize: typography.size.sm, fontWeight: '700', color: colors.warningText },
  postText: { fontSize: typography.size.xs, color: colors.warningText },
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  back: { flex: 1 },
  confirm: { flex: 2 },
  reason: { fontSize: typography.size.sm, fontWeight: '700', color: colors.warningText, textAlign: 'center' },
  btnContent: { height: 54 },
});
