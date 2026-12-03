import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import { signalScan } from '../../../services/scanFeedback';
import { packingService, type CreatedShipment, type PoolSack, type ShipmentDestination, type ShipmentPreview } from '../../../services/packing.service';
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
  type MismatchSummary,
  notedSacks,
  parseManualSackCount,
  poolToKurSacks,
  previewOrderIds,
  resolveBranch,
  returnTarget,
  toggleId,
  unweighedWarning,
} from './sevkKur';
import type { ShipmentSuccess } from './sevkBasari';
import { previewNotes, previewSackRows, previewTotals, shipmentErrorText } from './sevkOnizleme';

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
  // Cari yolunda topları zaten elde: önizlemede çuval içeriği ağ kullanmadan açılır.
  const poolById = useMemo(() => new Map<string, PoolSack>((poolQ.data?.data.sacks ?? []).map((s) => [s.id, s])), [poolQ.data]);
  const mismatchQ = useQuery({
    queryKey: ['sack-mismatch', 'bulk', sackIds.join(',')],
    queryFn: () => packingService.checkSackMismatches(sackIds.slice(0, 200)),
    enabled: sackIds.length > 0,
    staleTime: 30_000,
  });
  return { poolQ, groupsQ, routeCustomerId, poolCustomerName: poolCustomer?.name ?? null, sacks, sackIds, poolById, mismatch: mismatchSummary(mismatchQ.data) };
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
  orderIds: ReadonlySet<string>;
}) {
  const ids = previewOrderIds(i.orderIds);
  return useQuery({
    queryKey: ['shipment-preview', i.sackIds.join(','), i.customerId, i.branchId, ids.join(',')],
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
  onCreated: (created: CreatedShipment, warnings: string[]) => void;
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
      // Başarı sesi/titreşimi tek kanaldan; bildirim yerine tam ekran başarı sayfası (`BasariPage`).
      signalScan('accept');
      invalidateAfterShipment(qc, o.customerId);
      // Uyarı TOAST DEĞİL — başarı sayfasında liste; uyarı varken sayfa kendiliğinden kapanmaz.
      o.onCreated(res.data, res.warnings ?? []);
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      attempt.onFailure(e);
      Toast.show({ type: 'error', text1: 'Sevkiyat kurulamadı', text2: shipmentErrorText(e.message), visibilityTime: 8000 });
    },
  });
}

/**
 * Önizleme adımının modeli: satırlar + toplam TEK geçişte, yalnız sunucu yanıtı değişince;
 * uyarı bloğu (kısa liste) sunucu uyarıları + eldeki çuval sinyallerinden.
 */
function usePreviewModel(
  data: ShipmentPreview | undefined,
  extra: Omit<Parameters<typeof previewNotes>[0], 'serverWarnings'>,
  mismatch: MismatchSummary | null,
) {
  const base = useMemo(() => {
    const rows = previewSackRows(data?.sacks);
    return { rows, totals: previewTotals(rows, data?.totals), lines: data?.lines ?? [], warnings: data?.warnings ?? [] };
  }, [data]);
  // İçerik uyuşmazlığı uyarı bloğuna girmez; kendi tek satırlık şeridinde (`MismatchStrip`).
  return { ...base, notes: previewNotes({ serverWarnings: base.warnings, ...extra }), mismatch };
}

/** Sevk yönü kilidi (şube → cari zinciri sunucuda). */
function useDestinationLock(customerId: string | null, branchId: string | null) {
  return useQuery({
    queryKey: destinationLockQueryKey(customerId ?? '', branchId),
    queryFn: () => packingService.getDestinationLock(customerId ?? '', branchId),
    enabled: customerId !== null,
    staleTime: 10_000,
  });
}

/** Başarı sonrası bugünkü dönüş: parti adımı (cari çuvalları) ya da yığında iki/bir adım geri. */
function returnAfterShipment(nav: Nav, customerId: string | null, customerName: string | null) {
  const target = returnTarget(nav.getState().routes.map((r) => r.name));
  if (target.kind === 'lots') nav.popTo('SevkParti', { customerId: customerId ?? '', customerName: customerName ?? '' });
  else nav.pop(target.count);
}

export function useSevkKur() {
  const nav = useNavigation<Nav>();
  const params = useRoute<RouteProp<MainStackParamList, 'SevkKur'>>().params;
  const data = useSevkKurData(params);
  const { poolQ, groupsQ, sacks, sackIds, mismatch } = data;
  const branch = resolveBranch(sacks, params.branchId);
  const weighRequired = useShippingWeighRequiredEnabled();

  const [orderIds, setOrderIds] = useState<ReadonlySet<string>>(new Set());
  const [picked, setPicked] = useState<ShipmentDestination | null>(null);
  const [manualText, setManualText] = useState('');
  const [result, setResult] = useState<ShipmentSuccess | null>(null);
  const created = result !== null;
  const [step, setStep] = useState<'kur' | 'onizleme'>('kur');
  const cust = useKurCustomer(data, () => {
    setOrderIds(new Set());
    setPicked(null);
  });
  const { customerId, customerName } = cust;

  const lockQ = useDestinationLock(customerId, branch.branchId);
  const { destination, chosen } = resolveDestination({ lock: lockQ.data, picked });
  const previewQ = useShipmentPreview({ sackIds, customerId, branchId: branch.branchId, enabled: !branch.conflict && !cust.conflict, orderIds });
  const manual = parseManualSackCount(manualText);
  const model = usePreviewModel(previewQ.data?.data, {
    hasOrders: orderIds.size > 0,
    unweighed: unweighedWarning({ destination, weighRequired, sacks }),
    noted: notedSacks(sacks),
  }, mismatch);
  // Sabit kimlik: sanal listedeki memo'lu sipariş satırları her dokunuşta yeniden çizilmesin.
  const toggleOrder = useCallback((id: string) => setOrderIds((prev) => toggleId(prev, id)), []);

  const goBackToLots = () => returnAfterShipment(nav, customerId, customerName);
  const createMut = useCreateShipment({
    customerId: customerId ?? '',
    manualSackCount: manual.value,
    body: (clientToken) =>
      buildCreateShipmentBody({ sackIds, customerId: customerId ?? '', branchId: branch.branchId, orderIds, destination, chosen, clientToken }),
    onCreated: (c, warnings) => setResult({ id: c.id, shipmentNo: c.shipmentNo, dispatched: c.dispatched, warnings, totals: model.totals }),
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
    ...{ branch, sacks, orderIds, picked, setPicked, manualText, setManualText, result, gate },
    toggleOrder,
    poolById: data.poolById,
    model,
    lock: lockQ.data,
    manualInvalid: manual.invalid,
    preview: previewQ,
    pending: createMut.isPending,
    step,
    /** "Sevk Et" GÖNDERMEZ — önizleme adımını açar. */
    openPreview: () => gate.enabled && setStep('onizleme'),
    /** Önizleme hazır mı (onay düğmesi ancak o zaman açılır; sayıların otoritesi sunucu). */
    previewReady: !!previewQ.data,
    retryPreview: () => void previewQ.refetch(),
    // Gönderim YALNIZ önizlemeden. Çift dokunuş korunur: düğme uçuşta pasif + aynı deneme aynı token (sunucu replay).
    submit: () => step === 'onizleme' && gate.enabled && !!previewQ.data && !createMut.isPending && createMut.mutate(),
    close: goBackToLots,
    /** Geri: önizlemeden Kur'a, Kur'dan çıkış; gönderim uçuştayken hiçbir yere. */
    // Kurulduktan sonra geri = başarı sayfasının dönüşü (sevk ekranına geri dönülmez, çift gönderim yok).
    cancel: () => {
      if (createMut.isPending) return;
      if (created) goBackToLots();
      else if (step === 'onizleme') setStep('kur');
      else nav.goBack();
    },
  };
}

export type SevkKurState = ReturnType<typeof useSevkKur>;
