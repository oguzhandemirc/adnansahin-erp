import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModuleSheet from '../../../components/ModuleSheet';
import { packingService, type PoolSack } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { DistributeBody, emptyAndRemove } from './LotBulkSheets';
import { distributeResultText, splitDistributePreview } from './lotManage';
import { fmtMeters } from './lotShip';
import {
  SINGLE_DISTRIBUTE_ALSO_DELETE,
  bulkDistributeConfirm,
  bulkDistributeDescription,
  bulkDistributeTitle,
  bulkDistributeToast,
  singleDistributeConfirm,
  singleDistributeDescription,
  singleDistributeResult,
  singleDistributeTitle,
  type BulkMode,
} from './sackOps';

// =============================================================================
// Çuval DAĞIT pencereleri (Dilim C 12):
//  · Tek çuval (⋮ "Dağıt (içerik depoya)") — masaüstü `DistributeSackDialog`: "Boşalan çuvalı da
//    sil" varsayılan AÇIK (dağıt & sil = `remove(withContents)`, kapalı = `distribute`). Toplar elde
//    → etkilenen HER top/kartela listelenir.
//  · Seçili çuvallar (alt menü "İşlemler") — masaüstü `BulkDistributeSacksDialog`: açılır açılmaz
//    `distribute/preview` (yazma yok, her çuval + dokununca her top, engelli çuval sebebiyle);
//    "dagit" = `distribute/bulk` (çuval kaydı kalır), "sil" = çuval çuval `remove(withContents)`.
// Hata mesajı sunucudan AYNEN gösterilir.
// =============================================================================

const onErr = (title: string) => (e: Error) => {
  if (isWorkSessionLost(e)) return;
  Toast.show({ type: 'error', text1: title, text2: e.message });
};

export function SingleDistributeSheet({ sack, onDismiss, onDone }: { sack: PoolSack | null; onDismiss: () => void; onDone: (deleted: boolean) => void }) {
  const [alsoDelete, setAlsoDelete] = useState(true);
  useEffect(() => {
    if (sack) setAlsoDelete(true);
  }, [sack]);
  const mut = useMutation({
    mutationFn: async (del: boolean) => {
      if (del) await packingService.removeSack(sack!.id, true);
      else await packingService.distributeSack(sack!.id);
      return del;
    },
    onSuccess: (del) => {
      Toast.show({ type: 'success', text1: singleDistributeResult(sack?.sackNo ?? '', del) });
      onDismiss();
      onDone(del);
    },
    onError: onErr('Çuval dağıtılamadı'),
  });
  return (
    <ModuleSheet
      visible={sack !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={singleDistributeTitle(sack?.sackNo ?? '')}
      subtitle={sack ? singleDistributeDescription(sack) : ''}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={mut.isPending} disabled={mut.isPending} onPress={() => mut.mutate(alsoDelete)} testID="single-distribute-confirm">
            {singleDistributeConfirm(alsoDelete)}
          </Button>
        </>
      }
    >
      <TouchableRipple
        onPress={() => setAlsoDelete((v) => !v)}
        style={styles.check}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: alsoDelete }}
        testID="single-distribute-also-delete"
      >
        <View style={styles.checkInner}>
          <Icon source={alsoDelete ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={colors.brand} />
          <Text style={styles.checkText}>{SINGLE_DISTRIBUTE_ALSO_DELETE}</Text>
        </View>
      </TouchableRipple>
      {(sack?.rolls ?? []).map((r) => (
        <Text key={r.id} style={styles.line}>
          • {[r.barcode ?? '—', r.item.name, r.color?.name].filter(Boolean).join(' · ')} · {fmtMeters(r.currentQty)}
        </Text>
      ))}
      {(sack?.swatches ?? []).map((sw) => (
        <Text key={sw.id} style={styles.line}>
          • {sw.barcode ?? 'Kartela'} · kartela
        </Text>
      ))}
    </ModuleSheet>
  );
}

export function BulkSacksDistributeSheet({
  job,
  onDismiss,
  onDone,
}: {
  /** null = kapalı. */
  job: { mode: BulkMode; sackIds: string[] } | null;
  onDismiss: () => void;
  onDone: () => void;
}) {
  const mode = job?.mode ?? 'dagit';
  const preview = useQuery({
    queryKey: ['sack-bulk-distribute-preview', job?.mode, job?.sackIds],
    queryFn: async () => (await packingService.previewDistributeSacks(job!.sackIds)).data,
    enabled: !!job && job.sackIds.length > 0,
    staleTime: 0,
    gcTime: 0,
  });
  const { uygun, engelli } = splitDistributePreview(preview.data?.sacks ?? []);
  const mut = useMutation({
    mutationFn: async () => {
      if (mode === 'dagit') {
        const res = await packingService.distributeSacksBulk(uygun.map((s) => s.sackId));
        return bulkDistributeToast({ message: res.message, atlanan: res.data.atlanan });
      }
      const { done, skipped } = await emptyAndRemove(uygun);
      const all = [...engelli.map((s) => ({ sackNo: s.sackNo, sebep: s.engel ?? 'engel' })), ...skipped];
      return { type: all.length > 0 ? ('info' as const) : ('success' as const), text1: distributeResultText(done, all) };
    },
    onSuccess: (toast) => {
      Toast.show(toast);
      onDismiss();
      onDone();
    },
    onError: onErr(mode === 'sil' ? 'Çuvallar silinemedi' : 'Çuvallar dağıtılamadı'),
  });
  return (
    <ModuleSheet
      visible={job !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={bulkDistributeTitle(mode)}
      subtitle={bulkDistributeDescription(mode)}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button
            mode="contained"
            buttonColor={mode === 'sil' ? colors.danger : undefined}
            loading={mut.isPending}
            disabled={mut.isPending || preview.isLoading || uygun.length === 0}
            onPress={() => mut.mutate()}
            testID="bulk-distribute-confirm"
          >
            {bulkDistributeConfirm(mode, uygun.length)}
          </Button>
        </>
      }
    >
      <DistributeBody preview={preview.data} loading={preview.isLoading} error={preview.error as Error | null} uygun={uygun} engelli={engelli} />
    </ModuleSheet>
  );
}

const styles = StyleSheet.create({
  check: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 52, justifyContent: 'center', backgroundColor: palette.amber[50] },
  checkInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  checkText: { flex: 1, fontSize: typography.size.base, fontWeight: '600', color: colors.text },
  line: { fontSize: typography.size.sm, color: colors.textSecondary },
});
