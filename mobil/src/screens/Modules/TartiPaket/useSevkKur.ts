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
  kurCustomerLock,
  lotSubtitle,
  mismatchSummary,
  notedSacks,
  parseManualSackCount,
  poolToKurSacks,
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

/**
 * Çuval kaynağı iki yoldur: cari yolu (Paketleme) → `['pool-sacks', customerId]` önbelleği ∩ hâlâ
 * depoda olanlar; liste yolu ("Tüm Çuvallar") → rotadaki satır anlık görüntüsü (masaüstü diyalog
 * da liste satırlarını alır). Her iki yolda önizleme + kurulum sunucuda yeniden doğrulanır.
 */
function useSevkKurData(p: MainStackParamList['SevkKur']) {
  const routeCustomerId = p.sacks ? null : p.customerId;
  const poolQ = useQuery({
    queryKey: ['pool-sacks', routeCustomerId],
    queryFn: () => packingService.listCustomerPoolSacks(routeCustomerId ?? ''),
    enabled: routeCustomerId !== null,
    staleTime: 5_000,
  });
  const groupsQ = useQuery({
    queryKey: ['packing-groups', routeCustomerId],
    queryFn: () => packingService.listPackingGroups(routeCustomerId ?? ''),
    enabled: routeCustomerId !== null && !!p.packingGroupId && p.packingGroupId !== 'none',
    staleTime: 5_000,
  });
  const idSet = useMemo(() => new Set(p.sackIds), [p.sackIds]);
  const poolCustomer = poolQ.data?.data.customer;
  const sacks = useMemo(() => {
    if (p.sacks) return p.sacks.filter((s) => idSet.has(s.id));
    const pool = (poolQ.data?.data.sacks ?? []).filter((s) => idSet.has(s.id));
    return poolToKurSacks(pool, poolCustomer && routeCustomerId ? { id: routeCustomerId, name: poolCustomer.name } : null);
  }, [p.sacks, poolQ.data, poolCustomer, routeCustomerId, idSet]);
  const sackIds = useMemo(() => sacks.map((s) => s.id), [sacks]);
  const mismatchQ = useQuery({
    queryKey: ['sack-mismatch', 'bulk', sackIds.join(',')],
    queryFn: () => packingService.checkSackMismatches(sackIds.slice(0, 200)),
    enabled: sackIds.length > 0,
    staleTime: 30_000,
  });
  return { poolQ, groupsQ, routeCustomerId, poolCustomerName: poolCustomer?.name ?? null, sacks, sackIds, mismatch: mismatchSummary(mismatchQ.data) };
}

/**
 * Sevkiyatın müşterisi: cari yolu → rotanın carisi; liste yolu → çuvallardan kilit
 * (`kurCustomerLock`), müşterisiz kümede operatör seçer. Seçim değişince sipariş ve ilk yön
 * seçimi sıfırlanır (masaüstü: cari değişti → eski siparişler geçersiz).
 */
function useKurCustomer(d: ReturnType<typeof useSevkKurData>, onChange: () => void) {
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const lock = kurCustomerLock(d.sacks);
  const pickable = d.routeCustomerId === null && !lock.lockedId && !lock.conflict;
  const customerId = d.routeCustomerId ?? lock.lockedId ?? (pickable ? (picked?.id ?? null) : null);
  const customerName = d.routeCustomerId ? d.poolCustomerName : (lock.lockedName ?? (pickable ? (picked?.name ?? null) : null));
  return {
    customerId,
    customerName,
    conflict: lock.conflict,
    pickable,
    pick: (c: { id: string; name: string }) => {
      setPicked(c);
      onChange();
    },
  };
}

/** Canlı önizleme (`POST /shipping/shipments/preview`, salt-okunur) — sipariş kümesi anahtara girer. */
function useShipmentPreview(i: {
  sackIds: string[];
  customerId: string | null;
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
        customerId: i.customerId ?? '',
        branchId: i.branchId,
        ...(ids.length > 0 ? { orderIds: ids } : {}),
      }),
    enabled: i.sackIds.length > 0 && i.enabled && i.customerId !== null,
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
  const data = useSevkKurData(params);
  const { poolQ, groupsQ, sacks, sackIds, mismatch } = data;
  const branch = resolveBranch(sacks, params.branchId);
  const weighRequired = useShippingWeighRequiredEnabled();

  const [orderless, setOrderless] = useState(false);
  const [orderIds, setOrderIds] = useState<ReadonlySet<string>>(new Set());
  const [picked, setPicked] = useState<ShipmentDestination | null>(null);
  const [manualText, setManualText] = useState('');
  const [postWarnings, setPostWarnings] = useState<string[]>([]);
  const [created, setCreated] = useState(false);
  const cust = useKurCustomer(data, () => {
    setOrderIds(new Set());
    setPicked(null);
  });
  const { customerId, customerName } = cust;

  const lockQ = useQuery({
    queryKey: destinationLockQueryKey(customerId ?? '', branch.branchId),
    queryFn: () => packingService.getDestinationLock(customerId ?? '', branch.branchId),
    enabled: customerId !== null,
    staleTime: 10_000,
  });
  const { destination, chosen } = resolveDestination({ lock: lockQ.data, picked });
  const previewQ = useShipmentPreview({ sackIds, customerId, branchId: branch.branchId, enabled: !branch.conflict && !cust.conflict, orderless, orderIds });
  const manual = parseManualSackCount(manualText);

  const goBackToLots = () => {
    const target = returnTarget(nav.getState().routes.map((r) => r.name));
    if (target.kind === 'lots') nav.popTo('SevkParti', { customerId: customerId ?? '', customerName: customerName ?? '' });
    else nav.pop(target.count);
  };

  const createMut = useCreateShipment({
    customerId: customerId ?? '',
    manualSackCount: manual.value,
    body: (clientToken) =>
      buildCreateShipmentBody({ sackIds, customerId: customerId ?? '', branchId: branch.branchId, orderless, orderIds, destination, chosen, clientToken }),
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
    customerConflict: cust.conflict,
    customerPickable: cust.pickable,
  });

  return {
    params,
    loading: data.routeCustomerId !== null && poolQ.isLoading,
    customerId,
    customerName,
    customer: cust,
    lotName: params.packingGroupId ? lotSubtitle(params.packingGroupId, groupsQ.data?.data ?? []) : null,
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
