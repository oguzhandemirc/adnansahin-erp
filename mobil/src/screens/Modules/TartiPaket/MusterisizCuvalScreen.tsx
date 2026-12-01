import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import ScreenChrome from '../../../components/ScreenChrome';
import BottomActionBar, { type BottomAction } from '../../../components/BottomActionBar';
import { BarcodeScannerModal } from '../../../components/BarcodeScannerModal';
import { SackLabelPrinter, type SackLabelJob } from '../../../components/labels/SackLabelPrinter';
import { packingService, type SackDetail } from '../../../services/packing.service';
import { signalScan } from '../../../services/scanFeedback';
import { isWorkSessionLost } from '../../../services/api';
import { useAttemptToken } from '../../../offline/attemptToken';
import { useSackWeigh } from '../../../hooks/useSackWeigh';
import { useHardwareScanMode } from '../../../hooks/useScanMethod';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import type { MainStackParamList } from '../../../navigation/types';
import { colors, radius, spacing, typography } from '../../../theme';
import { ReassignCustomerSheet, type ReassignJob } from './ReassignCustomerSheet';
import { SackRollLine } from './SackRollLine';
import { barActionsFor } from './scanBarUi';
import { POOL_LOT } from './sevkGiris';
import { customerlessBarKeys, customerlessState, detailRolls, detailSummary, type CustomerlessState } from './musterisizCuval';

// =============================================================================
// MÜŞTERİSİZ ÇUVAL — parti içi görünümün müşterisiz (genel stok) karşılığı: içerik, top okutma,
// tartı, etiket, cari atama. Veri tek çuval `GET /sacks/:id/contents` (Paketleme'nin `/pool/sacks`
// ucu cari UUID'i ister); okutma `POST /sacks/:id/scan`. Cari atanınca o carinin Paketleme'sine,
// sevkiyata atanmışsa sevkiyat detayına geçilir (kararlar `musterisizCuval.ts`).
// =============================================================================

type Nav = NativeStackNavigationProp<MainStackParamList>;

/** Tek çuvala top okutma — çift okuma meşgulken reddedilir; sunucu mesajı aynen gösterilir. */
function useScanIntoSack(sackId: string, onAdded: () => void) {
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const onScan = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    if (busy.current) {
      signalScan('reject');
      return;
    }
    busy.current = true;
    try {
      const res = await packingService.scanIntoSack(sackId, code);
      signalScan('accept');
      Toast.show({ type: 'success', text1: res.data?.kind === 'SWATCH' ? 'Kartela eklendi' : 'Top eklendi', text2: res.message });
      onAdded();
    } catch (e) {
      signalScan('reject');
      Toast.show({ type: 'error', text1: 'Eklenemedi', text2: (e as Error).message, visibilityTime: 6000 });
    } finally {
      busy.current = false;
    }
  };
  return { open, setOpen, onScan };
}

/**
 * "Yeni Çuval" (müşterisiz liste) — `POST /sacks` müşterisiz; token mantıksal deneme başına
 * (`useAttemptToken`: başarıda yenilenir, belirsiz hatada yapışır → yeniden dokunuş aynı çuvalı alır).
 */
export function useOpenCustomerlessSack() {
  const nav = useNavigation<Nav>();
  const qc = useQueryClient();
  const attempt = useAttemptToken();
  return useMutation({
    mutationFn: () => packingService.openSack({ customerId: null, clientToken: attempt.token() }),
    onSuccess: (res) => {
      attempt.onSuccess();
      Toast.show({ type: 'success', text1: `Çuval açıldı: ${res.data.sackNo}`, text2: 'Topları bu çuvala okut.' });
      void qc.invalidateQueries({ queryKey: ['sack-search', 'list'] });
      nav.navigate('MusterisizCuval', { sackId: res.data.id, sackNo: res.data.sackNo });
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      attempt.onFailure(e);
      Toast.show({ type: 'error', text1: 'Çuval açılamadı', text2: e.message });
    },
  });
}

function buildActions(p: {
  nav: Nav;
  state: CustomerlessState | null;
  sackId: string;
  sackNo: string;
  weigh: ReturnType<typeof useSackWeigh>;
  openScan: () => void;
  onPrint: (j: SackLabelJob) => void;
  onReassign: (j: ReassignJob) => void;
}): BottomAction[] {
  const { nav, state, sackId, sackNo } = p;
  return [
    { key: 'okut', icon: 'barcode-scan', label: 'Top Okut', primary: true, onPress: p.openScan, accessibilityLabel: `Top okut, ${sackNo} çuvalına` },
    { key: 'tart', icon: 'scale', label: 'Tart', disabled: p.weigh.busy, onPress: () => void p.weigh.weigh({ id: sackId, label: sackNo }), accessibilityLabel: 'Çuvalı tart (kantardan oku ve kaydet)' },
    { key: 'etiket', icon: 'tag-outline', label: 'Etiket', onPress: () => p.onPrint({ sackId, label: sackNo }) },
    { key: 'cari', icon: 'account-switch-outline', label: 'Cari Ata', onPress: () => p.onReassign({ sackId, sackNo, customerId: null, customerName: null, branchId: null }) },
    {
      key: 'paketleme',
      icon: 'package-variant',
      label: 'Paketleme',
      primary: true,
      onPress: () => state?.kind === 'customer' && nav.replace('Paketleme', { customerId: state.customerId, packingGroupId: POOL_LOT }),
    },
    {
      key: 'sevkiyat',
      icon: 'truck-outline',
      label: 'Sevkiyat',
      primary: true,
      onPress: () => state?.kind === 'shipped' && nav.navigate('SevkiyatDetay', { shipmentId: state.shipmentId, shipmentNo: state.shipmentNo }),
    },
  ];
}

export default function MusterisizCuvalScreen() {
  usePortraitLock(useDeviceType() === 'phone');
  const nav = useNavigation<Nav>();
  const qc = useQueryClient();
  const { sackId, sackNo } = useRoute<RouteProp<MainStackParamList, 'MusterisizCuval'>>().params;
  const hardware = useHardwareScanMode();
  const q = useQuery({ queryKey: ['sack-contents', 'detail', sackId], queryFn: () => packingService.getSackDetail(sackId), staleTime: 3_000 });
  const refresh = () => {
    void q.refetch();
    void qc.invalidateQueries({ queryKey: ['sack-search', 'list'] });
  };
  const d = q.data?.data;
  const state = d ? customerlessState(d) : null;
  const scan = useScanIntoSack(sackId, refresh);
  const weigh = useSackWeigh(refresh);
  const [printJob, setPrintJob] = useState<SackLabelJob | null>(null);
  const [reassign, setReassign] = useState<ReassignJob | null>(null);
  const keys = state ? customerlessBarKeys(state) : [];
  const actions = buildActions({ nav, state, sackId, sackNo, weigh, openScan: () => scan.setOpen(true), onPrint: setPrintJob, onReassign: setReassign });

  return (
    <ScreenChrome title={sackNo} subtitle="Müşterisiz · genel stok" hidePlaceChip onStepBack={() => nav.goBack()}>
      <SackBody q={q} d={d} state={state} />
      <BottomActionBar actions={barActionsFor(actions.filter((a) => keys.includes(a.key)), hardware)} />
      <BarcodeScannerModal
        visible={scan.open}
        listenWhileHidden={state?.kind === 'open'}
        onDismiss={() => scan.setOpen(false)}
        onScan={(c) => void scan.onScan(c)}
        title={`${sackNo}'e okut`}
        continuous
      />
      <SackLabelPrinter job={printJob} onDone={() => setPrintJob(null)} />
      <ReassignCustomerSheet job={reassign} onDismiss={() => setReassign(null)} onDone={refresh} />
    </ScreenChrome>
  );
}

function SackBody({ q, d, state }: { q: { isLoading: boolean; error: unknown; refetch: () => unknown }; d: SackDetail | undefined; state: CustomerlessState | null }) {
  if (q.isLoading) return <ActivityIndicator style={styles.loading} />;
  if (!d) {
    return (
      <View style={styles.errorBox}>
        <Text style={styles.muted}>Çuval okunamadı: {(q.error as Error | null)?.message ?? 'bilinmeyen hata'}</Text>
        <Button mode="outlined" onPress={() => void q.refetch()}>Tekrar dene</Button>
      </View>
    );
  }
  const rolls = detailRolls(d);
  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
      <View style={styles.summary} testID="customerless-summary">
        <Text style={styles.summaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{detailSummary(d)}</Text>
        {state?.kind === 'customer' ? <Text style={styles.note}>Bu çuvala cari atandı: {state.customerName} — işlemler o carinin Paketleme ekranında.</Text> : null}
        {state?.kind === 'shipped' ? <Text style={styles.note}>Çuval {state.shipmentNo} sevkiyatında — içerik değiştirilemez.</Text> : null}
        {d.notes ? <Text style={styles.note} numberOfLines={2}>Not: {d.notes}</Text> : null}
      </View>
      {rolls.length === 0 && d.swatches.length === 0 ? <Text style={styles.muted}>Çuval boş — top okutun.</Text> : null}
      {rolls.map((r) => (
        <View key={r.id} style={styles.line}>
          <SackRollLine roll={r} quality={r.qualityGrade} />
        </View>
      ))}
      {d.swatches.map((w) => (
        <View key={w.id} style={styles.line}>
          <Text style={styles.swatch} numberOfLines={1}>Kartela · {w.color ? `${w.item.name} · ${w.color.name}` : w.item.name}</Text>
          <Text style={styles.muted}>{w.barcode ?? '—'}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.xs, paddingBottom: spacing.xxl },
  loading: { marginTop: spacing.xxl },
  errorBox: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, padding: spacing.md },
  summary: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface, gap: spacing.xs, marginBottom: spacing.xs },
  summaryText: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  note: { fontSize: typography.size.sm, color: colors.warningText },
  line: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.surface },
  swatch: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  muted: { fontSize: typography.size.sm, color: colors.textMuted, textAlign: 'center' },
});
