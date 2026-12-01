import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import { packingService, type ShipmentDestination } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { useAttemptToken } from '../../../offline/attemptToken';
import { useShippingWeighRequiredEnabled } from '../../../hooks/useFeatureFlags';
import type { MainStackParamList } from '../../../navigation/types';
import { destinationLockQueryKey, invalidateAfterShipment, resolveDestination } from './destinationDefault';
import {
  buildCreateShipmentBody,
  createGate,
  lotSubtitle,
  mismatchSummary,
  notedSacks,
  parseManualSackCount,
  previewOrderIds,
  resolveBranch,
  returnTarget,
  toggleId,
  unweighedWarning,
} from './sevkKur';

// =============================================================================
// Sevkiyat Kur ekranının durumu + sorguları + mutasyonu (ekran yalnız çizer).
// Masaüstü `CreateShipmentDialog` ile aynı akış: önizleme canlı, sevkiyat
// `POST /shipping/shipments` ile kurulur, çuval adedi beyanı SONRA ayrı uçla
// yazılır, sunucu uyarısı varsa ekran açık kalır ("Sevkiyat kuruldu — dikkat").
// İdempotency: ekran açılışı = bir mantıksal deneme; token `useAttemptToken`ten,
// belirsiz hatada yapışır (yeniden dokunuş aynı sevkiyatı geri alır, çift kayıt yok).
// =============================================================================

type Nav = NativeStackNavigationProp<MainStackParamList>;

function useSevkKurData(p: MainStackParamList['SevkKur']) {
  const poolQ = useQuery({
    queryKey: ['pool-sacks', p.customerId],
    queryFn: () => packingService.listCustomerPoolSacks(p.customerId),
    staleTime: 5_000,
  });
  const groupsQ = useQuery({
    queryKey: ['packing-groups', p.customerId],
    queryFn: () => packingService.listPackingGroups(p.customerId),
    enabled: p.packingGroupId !== 'none',
    staleTime: 5_000,
  });
  const idSet = useMemo(() => new Set(p.sackIds), [p.sackIds]);
  // Ayrıntı önbellekten; küme = dokunma anında görünen DOLU çuvallar ∩ hâlâ depoda olanlar.
  const sacks = useMemo(() => (poolQ.data?.data.sacks ?? []).filter((s) => idSet.has(s.id)), [poolQ.data, idSet]);
  const sackIds = useMemo(() => sacks.map((s) => s.id), [sacks]);
  const mismatchQ = useQuery({
    queryKey: ['sack-mismatch', 'bulk', sackIds.join(',')],
    queryFn: () => packingService.checkSackMismatches(sackIds.slice(0, 200)),
    enabled: sackIds.length > 0,
    staleTime: 30_000,
  });
  return { poolQ, groupsQ, sacks, sackIds, mismatch: mismatchSummary(mismatchQ.data) };
}

/** Canlı önizleme (`POST /shipping/shipments/preview`, salt-okunur) — sipariş kümesi anahtara girer. */
function useShipmentPreview(i: {
  sackIds: string[];
  customerId: string;
  branchId: string | null;
  enabled: boolean;
  orderless: boolean;
  orderIds: ReadonlySet<string>;
}) {
  const ids = previewOrderIds(i.orderless, i.orderIds);
  return useQuery({
    queryKey: ['shipment-preview', i.sackIds.join(','), i.customerId, i.branchId, i.orderless ? 'none' : ids.join(',')],
    queryFn: () =>
      packingService.previewCreateShipment({
        sackIds: i.sackIds,
        customerId: i.customerId,
        branchId: i.branchId,
        ...(ids.length > 0 ? { orderIds: ids } : {}),
      }),
    enabled: i.sackIds.length > 0 && i.enabled,
    staleTime: 3_000,
  });
}

/**
 * Sevkiyat kurma mutasyonu. Token gövdeye `attempt.token()` ile girer (ÜRETİLMEZ):
 * başarıda yenilenir, belirsiz hatada yapışır → yeniden dokunuş aynı sevkiyatı geri
 * alır. Çuval adedi beyanı kurulumdan SONRA ayrı uçla; düşerse sevkiyat sağlamdır.
 */
function useCreateShipment(o: {
  customerId: string;
  manualSackCount: number | null;
  body: (clientToken: string) => ReturnType<typeof buildCreateShipmentBody>;
  onCreated: (warnings: string[]) => void;
}) {
  const qc = useQueryClient();
  // Ekran açılışı = bir mantıksal deneme (hook ekranla birlikte doğar).
  const attempt = useAttemptToken();
  return useMutation({
    mutationFn: () => packingService.createShipmentFromSacks(o.body(attempt.token())),
    onSuccess: async (res) => {
      attempt.onSuccess();
      if (o.manualSackCount != null) {
        try {
          await packingService.setManualSackCount(res.data.id, o.manualSackCount);
        } catch {
          Toast.show({ type: 'info', text1: 'Çuval adedi yazılamadı', text2: 'Sevkiyat kuruldu — adedi sevkiyat detayındaki "Araca yüklenen çuval adedi" alanından girebilirsiniz.', visibilityTime: 6000 });
        }
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: res.data.dispatched ? `Sevk edildi: ${res.data.shipmentNo}` : `Sevkiyat kuruldu — onay bekliyor: ${res.data.shipmentNo}`,
      });
      invalidateAfterShipment(qc, o.customerId);
      // Uyarı TOAST DEĞİL, LİSTE — ekran açık kalır (masaüstü gerekçesi: düzeltme çağrısıdır, okunmalı).
      o.onCreated(res.warnings ?? []);
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      attempt.onFailure(e);
      Toast.show({ type: 'error', text1: 'Sevkiyat kurulamadı', text2: e.message, visibilityTime: 6000 });
    },
  });
}

export function useSevkKur() {
  const nav = useNavigation<Nav>();
  const params = useRoute<RouteProp<MainStackParamList, 'SevkKur'>>().params;
  const { customerId } = params;
  const { poolQ, groupsQ, sacks, sackIds, mismatch } = useSevkKurData(params);
  const customerName = poolQ.data?.data.customer.name ?? null;
  const branch = resolveBranch(sacks, params.branchId);
  const weighRequired = useShippingWeighRequiredEnabled();

  const [orderless, setOrderless] = useState(false);
  const [orderIds, setOrderIds] = useState<ReadonlySet<string>>(new Set());
  const [picked, setPicked] = useState<ShipmentDestination | null>(null);
  const [manualText, setManualText] = useState('');
  const [postWarnings, setPostWarnings] = useState<string[]>([]);
  const [created, setCreated] = useState(false);

  const lockQ = useQuery({
    queryKey: destinationLockQueryKey(customerId, branch.branchId),
    queryFn: () => packingService.getDestinationLock(customerId, branch.branchId),
    staleTime: 10_000,
  });
  const { destination, chosen } = resolveDestination({ lock: lockQ.data, picked });
  const previewQ = useShipmentPreview({ sackIds, customerId, branchId: branch.branchId, enabled: !branch.conflict, orderless, orderIds });
  const manual = parseManualSackCount(manualText);

  const goBackToLots = () => {
    const target = returnTarget(nav.getState().routes.map((r) => r.name));
    if (target.kind === 'lots') nav.popTo('SevkParti', { customerId, customerName: customerName ?? '' });
    else nav.pop(target.count);
  };

  const createMut = useCreateShipment({
    customerId,
    manualSackCount: manual.value,
    body: (clientToken) =>
      buildCreateShipmentBody({ sackIds, customerId, branchId: branch.branchId, orderless, orderIds, destination, chosen, clientToken }),
    onCreated: (warnings) => {
      setCreated(true);
      if (warnings.length > 0) setPostWarnings(warnings);
      else goBackToLots();
    },
  });

  const gate = createGate({
    customerId,
    sackCount: sackIds.length,
    branchConflict: branch.conflict,
    destination,
    destinationLoading: lockQ.isLoading,
    pending: createMut.isPending,
    created,
  });

  return {
    params,
    loading: poolQ.isLoading,
    customerName,
    lotName: lotSubtitle(params.packingGroupId, groupsQ.data?.data ?? []),
    ...{ branch, sacks, mismatch, orderless, setOrderless, orderIds, picked, setPicked, manualText, setManualText, postWarnings, gate },
    noted: notedSacks(sacks),
    unweighed: unweighedWarning({ destination, weighRequired, sacks }),
    toggleOrder: (id: string) => setOrderIds((prev) => toggleId(prev, id)),
    lock: lockQ.data,
    manualInvalid: manual.invalid,
    preview: previewQ,
    pending: createMut.isPending,
    // Çift dokunuş korunur: düğme uçuşta pasif + aynı deneme aynı token (sunucu replay).
    submit: () => gate.enabled && !createMut.isPending && createMut.mutate(),
    close: goBackToLots,
    cancel: () => !createMut.isPending && nav.goBack(),
  };
}

export type SevkKurState = ReturnType<typeof useSevkKur>;
