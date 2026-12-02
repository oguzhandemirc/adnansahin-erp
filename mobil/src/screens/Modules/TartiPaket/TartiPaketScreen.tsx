import React, { useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, TextInput, ActivityIndicator, TouchableRipple, Icon, Button } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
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
import { useSessionStore } from '../../../store/sessionStore';
import type { MainStackParamList } from '../../../navigation/types';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { gateQueryParams, gateTarget, gateWarning, withoutCustomerless } from './sevkGiris';
import { useSevkScanJump } from './useSevkScanJump';
import { CustomerlessEntry } from './CustomerlessEntry';
import { barActionsFor } from './scanBarUi';

// =============================================================================
// SEVKİYAT — GİRİŞ = CARİ SEÇİMİ (masaüstü `SackEntryGate` → `CustomerStep` emsali).
//   cari → [sevk partisi modunda] parti adımı (`SevkParti`) → Paketleme.
// TÜM cariler; arama, sıralama (sunucu varsayılanı: çuvalı olanlar üstte, sonra ad) ve
// sayfalama SUNUCUDA (`GET /shipping/sack-search/customers`, `gateQueryParams`). Satırda
// yalnız cari adı. "Müşterisiz çuvallar" başta SABİT giriş (`CustomerlessEntry`; aramadan
// bağımsız). Eylemler altta sabit menüde.
// =============================================================================

const PAGE_SIZE = 50;

export default function TartiPaketScreen() {
  const compact = useDeviceType() === 'phone';
  usePortraitLock(compact);
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { has } = usePermissions();
  const canShip = has('mobile:sevkiyat');
  const lotMode = usePackingLotMode();
  const { openScan, scanModal, hardware, triggerHint } = useSevkScanJump();

  // Bulunulan makine adı — telefonda başlık subtitle'ı (Ham Giriş/Kurşun/Tambur ile aynı desen).
  const activeSession = useSessionStore((s) => s.active);
  const machineName =
    activeSession?.machine?.name || activeSession?.machine?.code || activeSession?.station?.name || undefined;

  const [search, setSearch] = useState('');
  const terim = useDebouncedValue(search, 300).trim();

  // ⚠️ Terim SORGU ANAHTARINDA — yoksa eski cevap gösterilir. Tüm cariler; sıra sunucu varsayılanı.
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

  // Satırda YALNIZ cari adı (sayılar parti ekranında); bekleyen çuvalı olmayan cari soluk yazılır.
  const renderRow = (b: SackCustomerBucket) => (
    <TouchableRipple onPress={() => openCustomer(b)} style={styles.row} accessibilityRole="button" accessibilityLabel={b.name}>
      <View style={styles.rowInner}>
        <Text style={[styles.rowName, b.sackCount === 0 && styles.rowNameDim]} numberOfLines={2}>
          {b.name}
        </Text>
        <Icon source="chevron-right" size={22} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  );

  const emptyText = terim ? 'Aramayla eşleşen cari yok.' : 'Cari yok.';

  return (
    <ScreenChrome
      title="Sevkiyat"
      subtitle={compact ? machineName : undefined}
      hidePlaceChip={compact}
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

      <View style={styles.listWrap}>
        <FlashList
          data={rows}
          keyExtractor={(b) => b.customerId ?? '__customerless'}
          renderItem={({ item }) => renderRow(item)}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (customersQ.hasNextPage && !customersQ.isFetchingNextPage) void customersQ.fetchNextPage();
          }}
          ListHeaderComponent={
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
          ListEmptyComponent={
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
          ListFooterComponent={customersQ.isFetchingNextPage ? <ActivityIndicator style={styles.loading} /> : null}
        />
      </View>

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
  // Sıkı liste: tek satırlık ad ile 56 dp (dokunma hedefi ≥ 48); uzun ad 2 satıra iner.
  row: {
    minHeight: 56,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.xs + 2,
    justifyContent: 'center',
  },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  rowName: { flex: 1, fontSize: typography.size.base + 1, fontWeight: typography.weight.bold, color: colors.text },
  rowNameDim: { color: colors.textSecondary },
  listWrap: { flex: 1 },
  listContent: { padding: spacing.md, paddingBottom: spacing.xxl },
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
