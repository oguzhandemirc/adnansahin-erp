import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Switch, Text, TouchableRipple } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModuleSheet, { SheetField } from '../../../components/ModuleSheet';
import PickerModal from '../../../components/PickerModal';
import { printHtml } from '../../../services/printHtml';
import { isWorkSessionLost } from '../../../services/api';
import { sackDocsService, type ContentDumpSack, type PickListRow } from '../../../services/sackDocs.service';
import { useAttemptToken } from '../../../offline/attemptToken';
import { useSackDumpNameMode } from '../../../hooks/useFeatureFlags';
import { colors, radius, spacing, typography } from '../../../theme';
import { buildPickListHtml, fmtM, pickListOptionCounts, pickListTotals } from './pickListDoc';
import { buildSackDumpHtml } from './sackDumpHtml';
import { SACK_DUMP_NAME_MODE_OPTIONS, dumpHasNotes, dumpRowCount, dumpTooLargeText, fromDumpRows, type SackDumpNameMode } from './sackDumpModel';
import { docLimitText, isPrintCancel, type SackDocJob } from './sackDocs';

// =============================================================================
// Çeki Listesi / İçerik Dökümü penceresi — masaüstü `PickListPrintDialog` ve
// `SackContentDumpMenu` ikizi. Açılışta döküm TAZE çekilir (bayat kg/içerik basılmasın);
// seçenekler (not · iz · ad rejimi) tek seferlik, hiçbir yere yazılmaz. "Yazdır / PDF"
// kâğıdı HTML olarak `printHtml`e verir: Android yazdırma ekranı yazıcıya basar ya da
// "PDF olarak kaydet" der. Çeki listesinde CL numarası basımda SUNUCUDA doğar (token
// deneme başına tek); kâğıt dönen anlık görüntüden çizilir. Sunucu hatası aynen gösterilir.
// =============================================================================

const SUBTITLE = 'Çalışma kâğıdı — resmi belge değildir. Yazdır: yazıcı seçin ya da “PDF olarak kaydet”.';

function showError(title: string, e: unknown) {
  if (isWorkSessionLost(e as Error)) return;
  Toast.show({ type: 'error', text1: title, text2: (e as Error)?.message, visibilityTime: 6000 });
}

async function printDoc(html: string): Promise<void> {
  try {
    await printHtml({ html });
  } catch (e) {
    if (!isPrintCancel(e)) showError('Yazdırılamadı', e);
  }
}

function OptionRow({ label, hint, value, onChange, testID }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void; testID: string }) {
  return (
    <TouchableRipple onPress={() => onChange(!value)} style={[styles.opt, value && styles.optOn]} accessibilityRole="switch" accessibilityState={{ checked: value }} testID={testID}>
      <View style={styles.optInner}>
        <View style={styles.flex}>
          <Text style={styles.optLabel}>{label}</Text>
          <Text style={styles.optHint}>{hint}</Text>
        </View>
        <Switch value={value} onValueChange={onChange} />
      </View>
    </TouchableRipple>
  );
}

/** Çeki listesi gövdesi: özet + not/iz seçenekleri; "Yazdır" CL kaydını doğurur, sonra basar. */
function PickBody({ job, rows, onDone }: { job: Extract<SackDocJob, { kind: 'pick' }>; rows: PickListRow[]; onDone: () => void }) {
  const [withNotes, setWithNotes] = useState(false);
  const [withTags, setWithTags] = useState(false);
  const attempt = useAttemptToken();
  const { notedCount, taggedCount } = pickListOptionCounts(rows);
  const t = pickListTotals(rows);
  const mut = useMutation({
    mutationFn: () => sackDocsService.printPickList(job.sackIds, attempt.token()),
    onSuccess: async (res) => {
      attempt.onSuccess();
      if (res.data.reused) Toast.show({ type: 'info', text1: `Aynı içerik daha önce basılmış — ${res.data.manifestNo}` });
      await printDoc(buildPickListHtml(res.data, { withNotes, withTags }));
      onDone();
    },
    onError: (e) => {
      attempt.onFailure(e);
      showError('Çeki listesi basılamadı', e);
    },
  });
  return (
    <DocFooterBody
      summary={`${rows.length} çuval · ${t.totalRolls} top · ${fmtM(t.totalQty)} m${t.totalKg > 0 ? ` · ${fmtM(t.totalKg)} kg` : ''}`}
      pending={mut.isPending}
      onPrint={() => mut.mutate()}
    >
      {notedCount > 0 && <OptionRow label="Çuval notlarını yazdır" hint={`${notedCount} çuvalda not var — her çuvalın altına “Not: …” basılır.`} value={withNotes} onChange={setWithNotes} testID="doc-with-notes" />}
      {taggedCount > 0 && <OptionRow label="Çuval izlerini yazdır" hint={`${taggedCount} çuvalda iz var — notlardan ayrı seçenek.`} value={withTags} onChange={setWithTags} testID="doc-with-tags" />}
    </DocFooterBody>
  );
}

/** İçerik dökümü gövdesi: not seçeneği + ad rejimi (varsayılan ayardan, tek seferlik). */
function DumpBody({ job, data, refetch, onDone }: { job: Extract<SackDocJob, { kind: 'dump' }>; data: ContentDumpSack[]; refetch: () => Promise<ContentDumpSack[]>; onDone: () => void }) {
  const [withNotes, setWithNotes] = useState(false);
  const defaultMode = useSackDumpNameMode();
  const [mode, setMode] = useState<SackDumpNameMode | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const nameMode = mode ?? defaultMode;
  const dumps = fromDumpRows(data);
  const notesAvailable = dumpHasNotes(dumps);
  const mut = useMutation({
    mutationFn: async () => fromDumpRows(await refetch()),
    onSuccess: async (fresh) => {
      const tooLarge = dumpTooLargeText(dumpRowCount(fresh));
      if (tooLarge) return showError('Döküm basılamadı', new Error(tooLarge));
      await printDoc(buildSackDumpHtml(fresh, { withNotes: withNotes && dumpHasNotes(fresh), nameMode, scopeLabel: job.scopeLabel }));
      onDone();
    },
    onError: (e) => showError('Döküm alınamadı', e),
  });
  const rolls = dumps.reduce((a, d) => a + d.rolls.length, 0);
  return (
    <DocFooterBody summary={`${dumps.length} çuval · ${rolls} top`} pending={mut.isPending} onPrint={() => mut.mutate()}>
      {notesAvailable && <OptionRow label="Çuval notunu dahil et" hint="İç not — işaretlemezseniz basılmaz." value={withNotes} onChange={setWithNotes} testID="doc-with-notes" />}
      <SheetField label="Kumaş + renk adı" value={SACK_DUMP_NAME_MODE_OPTIONS.find((o) => o.value === nameMode)?.label ?? ''} placeholder="Seçin" onPress={() => setPickerOpen(true)} hint="Bu baskı için — ayar değişmez" />
      <PickerModal
        visible={pickerOpen}
        title="Kumaş + renk adı"
        options={SACK_DUMP_NAME_MODE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        selectedValue={nameMode}
        onSelect={(v) => {
          setMode(v as SackDumpNameMode);
          setPickerOpen(false);
        }}
        onDismiss={() => setPickerOpen(false)}
      />
    </DocFooterBody>
  );
}

/** Ortak gövde: özet satırı + seçenekler + "Yazdır / PDF" düğmesi (gövdenin sonunda, tek eylem). */
function DocFooterBody(p: { summary: string; pending: boolean; onPrint: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.body}>
      <Text style={styles.summary}>{p.summary}</Text>
      {p.children}
      <Button mode="contained" icon="printer" onPress={p.onPrint} loading={p.pending} disabled={p.pending} contentStyle={styles.btn} testID="doc-print">
        Yazdır / PDF
      </Button>
    </View>
  );
}

function useDocData(job: SackDocJob | null) {
  return useQuery({
    queryKey: ['sack-doc', job?.kind, job ? JSON.stringify(job.kind === 'pick' ? job.sackIds : job.scope) : null],
    queryFn: async (): Promise<{ pick?: PickListRow[]; dump?: ContentDumpSack[] }> =>
      job!.kind === 'pick' ? { pick: (await sackDocsService.pickList(job!.sackIds)).data } : { dump: (await sackDocsService.contentDump(job!.scope)).data },
    enabled: !!job && !docLimitText(job),
    staleTime: 0,
    gcTime: 0,
  });
}

export function SackDocSheet({ job, onDismiss }: { job: SackDocJob | null; onDismiss: () => void }) {
  const q = useDocData(job);
  const limit = job ? docLimitText(job) : null;
  const body = (() => {
    if (!job) return null;
    if (limit) return <Text style={styles.error}>{limit}</Text>;
    if (q.isLoading) return <ActivityIndicator style={styles.loading} />;
    if (q.isError) return <Text style={styles.error}>Döküm alınamadı: {(q.error as Error).message}</Text>;
    if (job.kind === 'pick') return <PickBody job={job} rows={q.data?.pick ?? []} onDone={onDismiss} />;
    const refetch = async () => (await q.refetch({ throwOnError: true })).data?.dump ?? [];
    return <DumpBody job={job} data={q.data?.dump ?? []} refetch={refetch} onDone={onDismiss} />;
  })();
  return (
    <ModuleSheet
      visible={!!job}
      onDismiss={onDismiss}
      size="sm"
      title={job?.title ?? ''}
      subtitle={SUBTITLE}
      subtitleLines={0}
      footer={
        <Button mode="outlined" onPress={onDismiss} contentStyle={styles.btn} testID="doc-close">
          Kapat
        </Button>
      }
    >
      {body}
    </ModuleSheet>
  );
}

/** Ekranlara tek giriş: `open(job)` + pencere. */
export function useSackDocs() {
  // Pencere kapanınca iş düşer; yeniden açılış = taze döküm + yeni deneme (gövde yeniden doğar → yeni token).
  const [job, setJob] = useState<SackDocJob | null>(null);
  return { open: setJob, sheet: <SackDocSheet job={job} onDismiss={() => setJob(null)} /> };
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: spacing.sm },
  summary: { fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  opt: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 56, justifyContent: 'center' },
  optOn: { borderColor: colors.brand },
  optInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  optLabel: { fontSize: typography.size.base, fontWeight: '600', color: colors.text },
  optHint: { fontSize: typography.size.xs, color: colors.textSecondary },
  loading: { marginVertical: spacing.lg },
  error: { fontSize: typography.size.sm, color: colors.danger },
  btn: { height: 52 },
});
