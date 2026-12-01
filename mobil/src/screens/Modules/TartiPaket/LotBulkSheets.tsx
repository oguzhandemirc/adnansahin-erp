import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModuleSheet from '../../../components/ModuleSheet';
import { packingService, type DistributePreview } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import {
  DISTRIBUTE_DESCRIPTION,
  distributeTitle,
  RELEASE_DESCRIPTION,
  RELEASE_OPTIONS,
  distributeConfirmLabel,
  distributeResultText,
  distributeSackLine,
  distributeSummaryText,
  releaseConfirmLabel,
  releaseTitle,
  splitDistributePreview,
  type ReleaseTarget,
} from './lotManage';

// =============================================================================
// Parti ⋮ TOPLU eylemleri — kapsam PARTİNİN TAMAMI (masaüstü `PackingLotActions`):
//  · "Çuvalları havuza çıkar…": id taşımaz, `/release` kapsamı sunucuda çözer.
//  · "Topları depoya çek…": depodaki çuval id'leri SUNUCUDAN cursor sonuna kadar
//    (`fetchLotWarehouseSackIds`) → önizleme (yazma yok; HER çuval, dokununca HER top;
//    engelli çuval sebebiyle) → onay → çuval çuval "boşalt + sil" (`removeSack(id, true)`,
//    masaüstü `BulkDistributeSacksDialog` mod "sil" ile aynı yol).
// =============================================================================

type BulkLot = { id: string; name: string; sackCount: number };
const onErr = (title: string) => (e: Error) => {
  if (isWorkSessionLost(e)) return;
  Toast.show({ type: 'error', text1: title, text2: e.message });
};

export function LotReleaseSheet({ lot, onDismiss, onDone }: { lot: BulkLot | null; onDismiss: () => void; onDone: () => void }) {
  const [target, setTarget] = useState<ReleaseTarget>('CUSTOMER');
  useEffect(() => {
    if (lot) setTarget('CUSTOMER');
  }, [lot]);
  const mut = useMutation({
    mutationFn: () => packingService.releasePackingGroupSacks(lot!.id, target),
    onSuccess: (res) => {
      Toast.show({ type: res.data.skippedPlanned > 0 ? 'info' : 'success', text1: res.message ?? 'Çuvallar çıkarıldı' });
      onDismiss();
      onDone();
    },
    onError: onErr('Çuvallar çıkarılamadı'),
  });
  return (
    <ModuleSheet
      visible={lot !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={releaseTitle(lot?.name ?? '')}
      subtitle={RELEASE_DESCRIPTION}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={mut.isPending} disabled={mut.isPending} onPress={() => mut.mutate()} testID="lot-release-confirm">
            {releaseConfirmLabel(lot?.sackCount ?? 0)}
          </Button>
        </>
      }
    >
      {RELEASE_OPTIONS.map((o) => (
        <TouchableRipple
          key={o.value}
          onPress={() => setTarget(o.value)}
          style={[styles.option, target === o.value && styles.optionOn]}
          accessibilityRole="radio"
          accessibilityState={{ checked: target === o.value }}
        >
          <View style={styles.optionInner}>
            <Icon source={target === o.value ? 'radiobox-marked' : 'radiobox-blank'} size={22} color={colors.brand} />
            <View style={styles.flex}>
              <Text style={styles.optionTitle}>{o.title}</Text>
              <Text style={styles.optionDesc}>{o.description}</Text>
            </View>
          </View>
        </TouchableRipple>
      ))}
    </ModuleSheet>
  );
}

/** Önizleme + çuval çuval boşalt-sil. Engelli çuval atlanır; tek çuvalın hatası kalanları durdurmaz. */
export async function emptyAndRemove(rows: readonly { sackId: string; sackNo: string }[]) {
  const skipped: { sackNo: string; sebep: string }[] = [];
  let done = 0;
  for (const r of rows) {
    try {
      await packingService.removeSack(r.sackId, true);
      done += 1;
    } catch (e) {
      if (isWorkSessionLost(e)) throw e;
      skipped.push({ sackNo: r.sackNo, sebep: (e as Error).message });
    }
  }
  return { done, skipped };
}

export function LotDistributeSheet({ lot, onDismiss, onDone }: { lot: BulkLot | null; onDismiss: () => void; onDone: () => void }) {
  const preview = useQuery({
    queryKey: ['lot-distribute-preview', lot?.id],
    queryFn: async () => (await packingService.previewDistributeSacks(await packingService.fetchLotWarehouseSackIds(lot!.id))).data,
    enabled: !!lot,
    staleTime: 0,
    gcTime: 0,
  });
  const { uygun, engelli } = splitDistributePreview(preview.data?.sacks ?? []);
  const mut = useMutation({
    mutationFn: () => emptyAndRemove(uygun),
    onSuccess: ({ done, skipped }) => {
      const all = [...engelli.map((s) => ({ sackNo: s.sackNo, sebep: s.engel ?? 'engel' })), ...skipped];
      Toast.show({ type: all.length > 0 ? 'info' : 'success', text1: distributeResultText(done, all) });
      onDismiss();
      onDone();
    },
    onError: onErr('Toplar depoya çekilemedi'),
  });
  return (
    <ModuleSheet
      visible={lot !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={distributeTitle(lot?.name ?? '')}
      subtitle={DISTRIBUTE_DESCRIPTION}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button
            mode="contained"
            buttonColor={colors.danger}
            loading={mut.isPending}
            disabled={mut.isPending || preview.isLoading || uygun.length === 0}
            onPress={() => mut.mutate()}
            testID="lot-distribute-confirm"
          >
            {distributeConfirmLabel(uygun.length)}
          </Button>
        </>
      }
    >
      <DistributeBody preview={preview.data} loading={preview.isLoading} error={preview.error as Error | null} uygun={uygun} engelli={engelli} />
    </ModuleSheet>
  );
}

export type PreviewSack = DistributePreview['sacks'][number];

export function DistributeBody(p: { preview: DistributePreview | undefined; loading: boolean; error: Error | null; uygun: PreviewSack[]; engelli: PreviewSack[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  if (p.loading) return <ActivityIndicator style={styles.loading} color={colors.brand} />;
  if (p.error) return <Text style={styles.error}>Önizleme alınamadı: {p.error.message}</Text>;
  const toggle = (id: string) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <>
      {p.preview ? <Text style={styles.summary}>{distributeSummaryText(p.preview.ozet)}</Text> : null}
      {p.uygun.length === 0 ? <Text style={styles.muted}>Dağıtılabilecek çuval yok.</Text> : null}
      {p.uygun.map((s) => (
        <View key={s.sackId} style={styles.sackBox}>
          <TouchableRipple onPress={() => toggle(s.sackId)} accessibilityRole="button" accessibilityLabel={`${distributeSackLine(s)}, toplarını göster`}>
            <View style={styles.sackRow}>
              <Icon source={open.has(s.sackId) ? 'chevron-down' : 'chevron-right'} size={20} color={colors.textSecondary} />
              <Text style={styles.sackText}>{distributeSackLine(s)}</Text>
            </View>
          </TouchableRipple>
          {open.has(s.sackId)
            ? s.rolls.map((r) => (
                <Text key={r.id} style={styles.rollText}>
                  {[r.barcode ?? '—', r.item, r.color].filter(Boolean).join(' · ')} · {Math.round(r.meters)} m
                </Text>
              ))
            : null}
        </View>
      ))}
      {p.engelli.length > 0 ? (
        <View style={styles.blocked}>
          <Text style={styles.blockedTitle}>{p.engelli.length} çuval dağıtılamaz</Text>
          {p.engelli.map((s) => (
            <Text key={s.sackId} style={styles.blockedText}>
              {s.sackNo} — {s.engel}
            </Text>
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  option: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 56 },
  optionOn: { borderColor: colors.brand, backgroundColor: palette.amber[50] },
  optionInner: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.md },
  optionTitle: { fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  optionDesc: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 2 },
  loading: { marginVertical: spacing.xl },
  error: { fontSize: typography.size.sm, color: colors.danger },
  summary: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  muted: { fontSize: typography.size.sm, color: colors.textMuted },
  sackBox: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sackRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  sackText: { flex: 1, fontSize: typography.size.sm, fontWeight: '600', color: colors.text },
  rollText: { fontSize: typography.size.xs, color: colors.textSecondary, paddingLeft: 28, paddingBottom: 4 },
  blocked: { borderWidth: 1, borderColor: palette.amber[500], backgroundColor: palette.amber[50], borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  blockedTitle: { fontSize: typography.size.sm, fontWeight: '700', color: colors.warningText },
  blockedText: { fontSize: typography.size.xs, color: colors.text },
});
