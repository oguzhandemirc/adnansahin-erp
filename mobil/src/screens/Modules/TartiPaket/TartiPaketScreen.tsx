import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, TextInput, ActivityIndicator, TouchableRipple, Button } from 'react-native-paper';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { searchOutlineStyle } from '../../../components/searchField';
import ScreenChrome from '../../../components/ScreenChrome';
import RefreshButton from '../../../components/RefreshButton';
import BottomActionBar from '../../../components/BottomActionBar';
import { packingService, type SackCustomerBucket } from '../../../services/packing.service';
import { usePermissions } from '../../../hooks/usePermission';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useManualRefresh } from '../../../hooks/useManualRefresh';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { usePackingLotMode } from '../../../hooks/useFeatureFlags';
import type { MainStackParamList } from '../../../navigation/types';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { gateQueryParams, gateTarget, gateWarning, withoutCustomerless } from './sevkGiris';
import { useSevkScanJump } from './useSevkScanJump';
import { CustomerlessEntry } from './CustomerlessEntry';
import { barActionsFor } from './scanBarUi';
import { CustomerGateList } from './CustomerGateList';
import { wantsFullList } from './alphaIndex';

// =============================================================================
// SEVKİYAT — GİRİŞ = CARİ SEÇİMİ (masaüstü `SackEntryGate` → `CustomerStep` emsali).
//   cari → [sevk partisi modunda] parti adımı (`SevkParti`) → Paketleme.
// TÜM cariler; arama, sıralama (TEK sıra: ada göre A→Z, Türkçe harmanlama) ve
// sayfalama SUNUCUDA (`GET /shipping/sack-search/customers`, `gateQueryParams`). Satırda
// yalnız cari adı. "Müşterisiz çuvallar" başta SABİT giriş (`CustomerlessEntry`; aramadan
// bağımsız). Eylemler altta sabit menüde. Sağ kenarda alfabe şeridi (`CustomerGateList`):
// aramasızken sayfalar arka arkaya SONUNA kadar çekilir (≤ 500 cari; üstünde şerit yok).
// =============================================================================

/** Sunucunun `/sack-search/customers` sayfa tavanı (`limit` ≤ 200): tam liste en az turda gelir. */
const PAGE_SIZE = 200;

export default function TartiPaketScreen() {
  const compact = useDeviceType() === 'phone';
  usePortraitLock(compact);
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { has } = usePermissions();
  const canShip = has('mobile:sevkiyat');
  const lotMode = usePackingLotMode();
  const { openScan, scanModal, hardware, triggerHint } = useSevkScanJump();

  const [search, setSearch] = useState('');
  const terim = useDebouncedValue(search, 300).trim();

  // ⚠️ Terim SORGU ANAHTARINDA — yoksa eski cevap gösterilir. Tüm cariler; sıra ada göre (sunucuda).
  const customersQ = useInfiniteQuery({
    queryKey: ['sack-search', 'customers', terim],
    queryFn: ({ pageParam }) => packingService.listSackCustomers(gateQueryParams(terim, pageParam, PAGE_SIZE)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data?.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  // Müşterisiz kova listede DEĞİL, başta sabit giriştir (`CustomerlessEntry`).
  const rows = useMemo(
    () => withoutCustomerless((customersQ.data?.pages ?? []).flatMap((p) => p.data?.items ?? [])),
    [customersQ.data],
  );
  // Alfabe şeridi tam liste ister: aramasızken sayfalar arka arkaya (hata olursa durur, kaydırma yine çeker).
  // (Yer tutucu veri — önceki aramanın cevabı — ve süren çekim beklenir.)
  const { hasNextPage, isFetching, isPlaceholderData, isFetchNextPageError, fetchNextPage } = customersQ;
  const fullList = wantsFullList({ searching: terim !== '', count: rows.length, hasMore: hasNextPage });
  useEffect(() => {
    if (fullList && !isFetching && !isPlaceholderData && !isFetchNextPageError) void fetchNextPage();
  }, [fullList, isFetching, isPlaceholderData, isFetchNextPageError, fetchNextPage, rows.length]);

  // Sevk kapısı sayacı (PLANNED) — köprü kartı (koşullu, listenin üstünde).
  const boardQ = useQuery({
    queryKey: ['sack-store', 'board', 'bridge'],
    queryFn: () => packingService.listSackStoreBoard({ limit: 30 }),
    enabled: canShip,
    staleTime: 10_000,
  });
  const doorCount = boardQ.data?.data.length ?? 0;
  const doorMore = boardQ.data?.pagination.hasMore ?? false;

  const headerRefresh = useManualRefresh(
    [() => customersQ.refetch(), () => boardQ.refetch()],
    'Liste güncellendi',
  );

  const warning = gateWarning(customersQ.data?.pages);

  const openCustomer = (b: SackCustomerBucket) => {
    const t = gateTarget(b, lotMode);
    if (t.kind === 'customerless') {
      nav.navigate('SackSearch', { customerless: true });
      return;
    }
    if (t.kind === 'lots') nav.navigate('SevkParti', { customerId: t.customerId, customerName: t.customerName });
    else nav.navigate('Paketleme', t.params);
  };

  const emptyText = terim ? 'Aramayla eşleşen cari yok.' : 'Cari yok.';

  return (
    <ScreenChrome
      title="Sevkiyat"
      // Başlık tek satır "Sevkiyat": oturumun yer adı (ör. "Sevkiyat / Paketleme") YALNIZ bu ekranda gizli.
      hidePlaceChip
      headerExtras={
        <RefreshButton
          headerStyle
          onPress={headerRefresh.onRefresh}
          refreshing={headerRefresh.refreshing}
          isError={headerRefresh.isError}
          errorMessage={headerRefresh.errorMessage}
          successMessage={headerRefresh.successMessage}
        />
      }
    >
      {/* Arama sabit üst şerit: liste dolunca klavyenin altına inmez. */}
      <View style={styles.searchBar}>
        <TextInput
          mode="outlined"
          outlineStyle={searchOutlineStyle}
          dense
          value={search}
          onChangeText={setSearch}
          placeholder="Cari ara (ad ya da kod)…"
          left={<TextInput.Icon icon="magnify" />}
          right={search ? <TextInput.Icon icon="close" onPress={() => setSearch('')} /> : null}
          style={styles.searchBox}
          autoCorrect={false}
        />
      </View>
      {warning ? <Text style={styles.warning}>{warning}</Text> : null}

      <CustomerGateList
          rows={rows}
          searching={terim !== ''}
          hasMore={hasNextPage}
          onPress={openCustomer}
          onEndReached={() => {
            if (customersQ.hasNextPage && !customersQ.isFetchingNextPage) void customersQ.fetchNextPage();
          }}
          header={
            <>
              {canShip && doorCount > 0 ? (
                <TouchableRipple onPress={() => nav.navigate('Sevkiyat')} style={styles.bridge}>
                  <View style={styles.bridgeInner}>
                    <Text style={styles.bridgeText}>
                      {doorCount}
                      {doorMore ? '+' : ''} sevkiyat kapıda (kamyon bekliyor)
                    </Text>
                    <Text style={styles.bridgeCta}>Sevk Çıkışı →</Text>
                  </View>
                </TouchableRipple>
              ) : null}
              <CustomerlessEntry onPress={() => nav.navigate('SackSearch', { customerless: true })} />
            </>
          }
          empty={
            customersQ.isLoading ? (
              <ActivityIndicator style={styles.loading} />
            ) : customersQ.isError ? (
              <View style={styles.errorBox}>
                <Text style={styles.emptyText}>Cari listesi alınamadı: {(customersQ.error as Error).message}</Text>
                <Button mode="outlined" onPress={() => void customersQ.refetch()}>
                  Tekrar dene
                </Button>
              </View>
            ) : (
              <Text style={styles.emptyText}>{emptyText}</Text>
            )
          }
          footer={customersQ.isFetchingNextPage ? <ActivityIndicator style={styles.loading} /> : null}
      />

      <BottomActionBar
        above={triggerHint}
        actions={barActionsFor(
          [
            { key: 'okut', icon: 'barcode-scan', label: 'Okut', onPress: openScan, accessibilityLabel: 'Çuval ya da top okut, carisine git' },
            { key: 'tum-cuvallar', icon: 'package-variant-closed', label: 'Tüm Çuvallar', labelLines: 2, onPress: () => nav.navigate('SackSearch') },
            { key: 'cuval-duzelt', icon: 'package-variant', label: 'Çuval Düzelt', onPress: () => nav.navigate('CuvalDuzelt') },
            { key: 'hizli-siparis', icon: 'lightning-bolt', label: 'Hızlı Sipariş', onPress: () => nav.navigate('HizliSiparis') },
            { key: 'gecmis', icon: 'history', label: 'Geçmiş', onPress: () => nav.navigate('SevkiyatGecmisi') },
          ],
          hardware,
        )}
      />
      {scanModal}
    </ScreenChrome>
  );
}

const styles = StyleSheet.create({
  warning: {
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.amber[500],
    backgroundColor: palette.amber[50],
    fontSize: typography.size.xs,
    color: colors.warningText,
  },
  loading: { marginTop: spacing.xxl },
  emptyText: { fontSize: typography.size.sm, color: colors.textMuted, marginVertical: spacing.md, textAlign: 'center' },
  searchBar: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.appBg },
  searchBox: { backgroundColor: colors.surface },
  bridge: { borderRadius: radius.md, backgroundColor: palette.blue[800], marginBottom: spacing.sm },
  bridgeInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.md },
  bridgeText: { color: colors.textOnDark, fontWeight: typography.weight.semibold, flexShrink: 1 },
  bridgeCta: { color: palette.blue[100], fontWeight: typography.weight.bold },
  errorBox: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
});
