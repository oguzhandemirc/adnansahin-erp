import React, { useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, ActivityIndicator, TouchableRipple, Icon, TextInput } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { searchOutlineStyle } from '../../../components/searchField';
import ScreenChrome from '../../../components/ScreenChrome';
import RefreshButton from '../../../components/RefreshButton';
import BottomActionBar from '../../../components/BottomActionBar';
import { packingService, type PackingGroupSummary } from '../../../services/packing.service';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useManualRefresh } from '../../../hooks/useManualRefresh';
import type { MainStackParamList } from '../../../navigation/types';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { POOL_LOT, lotNoteLine, lotRowMeta, lotRowParams, lotTitle, newSackParams, poolRowMeta, sortLotsNewestFirst } from './sevkGiris';
import { LOT_SEARCH_PLACEHOLDER, filterLots, showLotSearch } from './lotList';
import { LotSummaryColumns } from './LotSummaryColumns';
import { useSevkScanJump } from './useSevkScanJump';
import { barActionsFor } from './scanBarUi';
import { useCreateLot } from './useCreateLot';
import { poolSacksQuery, useOpenSack } from './useOpenSack';
// =============================================================================
// SEVKİYAT — PARTİ ADIMI (yalnız sevk partisi modunda; masaüstü `PackingLotListView` emsali).
// En üstte SABİT "Partisiz çuvallar (havuz)" satırı — boşsa soluk kalır, KAYBOLMAZ;
// altında carinin AÇIK sevk partileri (en yeni üstte). Satır → Paketleme, seçilen
// parti ön seçili. "Yeni Parti" boş sevk partisi açar (masaüstü "Sevk Partisi Oluştur" ikizi).
// Üstte tek sırada özet sütunları (`LotSummaryColumns`); arama istemcide ve yalnız 6+ partide
// (`lotList.ts`). Liste cari başına TAMDIR (sunucu cursor'suz döner) → istemcide süzmek güvenli.
// =============================================================================

export default function SevkPartiScreen() {
  usePortraitLock(useDeviceType() === 'phone');
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { customerId, customerName } = useRoute<RouteProp<MainStackParamList, 'SevkParti'>>().params;
  const { openScan, scanModal, hardware, triggerHint } = useSevkScanJump();

  // Anahtar Paketleme ekranıyla AYNI (`['packing-groups', customerId]`, aynı uç) — önbellek paylaşılır.
  const lotsQ = useQuery({
    queryKey: ['packing-groups', customerId],
    queryFn: () => packingService.listPackingGroups(customerId),
    staleTime: 5_000,
  });
  const summaryQ = useQuery({
    queryKey: ['packing-lot-summary', customerId],
    queryFn: () => packingService.packingLotSummary(customerId),
    staleTime: 5_000,
  });
  // Arama İSTEMCİDE (liste cari başına tam; `lotList.ts`), sıra SABİT en yeni üstte. Ararken havuz satırı gizlenir (masaüstü).
  const [query, setQuery] = useState('');
  const allLots = lotsQ.data?.data ?? [];
  const lots = useMemo(() => sortLotsNewestFirst(filterLots(lotsQ.data?.data ?? [], query)), [lotsQ.data, query]);
  const searching = query.trim().length > 0;
  const pool = summaryQ.data?.data.ungrouped;

  const headerRefresh = useManualRefresh([() => lotsQ.refetch(), () => summaryQ.refetch()], 'Liste güncellendi');

  const open = (lot: string) => nav.navigate('Paketleme', lotRowParams(customerId, lot));
  // Yeni (boş) parti oluşunca o partiyle Paketleme açılır; "Yeni Çuval" çuvalı bu partide açar.
  const createLot = useCreateLot(customerId, (lot) => open(lot.id));
  // "Yeni Çuval": partisiz havuzda GERÇEKTEN çuval açar (Paketleme ile ortak yol), sonra havuz
  // görünümü o çuval AKTİF açılır. Liste önbelleği önce tazelenir: eski önbellekte yeni çuval
  // yoksa Paketleme'nin "aktif listede değil → son çuval" kuralı onu ezerdi. Hata → ekran değişmez.
  const qc = useQueryClient();
  const newSack = useOpenSack({
    customerId,
    branchId: null,
    onOpened: async (sackId) => {
      await qc.fetchQuery(poolSacksQuery(customerId)).catch(() => undefined);
      nav.navigate('Paketleme', newSackParams(customerId, sackId));
    },
  });

  // Havuz satırı KOMPAKT: tek satır (≈ 56 dp) — başlık + yanında "N çuval · N top" (metraj yok).
  const poolMeta = pool ? poolRowMeta(pool) : summaryQ.isError ? 'Sayı alınamadı' : '…';
  const poolRow = (
    <TouchableRipple
      onPress={() => open(POOL_LOT)}
      style={[styles.poolRow]}
      accessibilityRole="button"
      accessibilityLabel={`Partisiz çuvallar (havuz), ${poolMeta}`}
    >
      <View style={styles.poolInner}>
        <Icon source="package-variant-closed" size={18} color={colors.textSecondary} />
        <Text style={[styles.poolName, pool?.sackCount === 0 && styles.rowNameDim]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
          Partisiz çuvallar (havuz)
        </Text>
        <Text style={styles.poolMeta} numberOfLines={1}>
          {poolMeta}
        </Text>
        <Icon source="chevron-right" size={20} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  );

  const renderLot = (lot: PackingGroupSummary) => {
    const note = lotNoteLine(lot);
    return (
    <TouchableRipple
      onPress={() => open(lot.id)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${lotTitle(lot)}, ${lotRowMeta(lot)}${note ? `, not: ${note}` : ''}`}
    >
      <View style={styles.rowInner}>
        <View style={styles.rowText}>
          <Text style={styles.rowName} numberOfLines={1}>
            {lotTitle(lot)}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {lotRowMeta(lot)}
          </Text>
          {note ? (
            <Text style={styles.rowNote} numberOfLines={1} ellipsizeMode="tail">
              {note}
            </Text>
          ) : null}
        </View>
        <Icon source="chevron-right" size={24} color={colors.textMuted} />
      </View>
    </TouchableRipple>
    );
  };

  return (
    <ScreenChrome
      title={customerName}
      subtitle="Sevk partisi seç"
      onStepBack={() => nav.goBack()}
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
      <View style={styles.listWrap}>
        <FlashList
          data={lots}
          keyExtractor={(l) => l.id}
          renderItem={({ item }) => renderLot(item)}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View>
              <LotSummaryColumns customerId={customerId} summary={summaryQ.data?.data} openLots={lotsQ.data?.data} />
              {searching ? null : poolRow}
              {showLotSearch(allLots.length, query) ? <LotSearch query={query} onQuery={setQuery} /> : null}
            </View>
          }
          // Parti yoksa liste alanı BOŞ kalır (bilgi yazısı yok); yalnız yükleniyor / hata / arama sonucu yok.
          ListEmptyComponent={
            lotsQ.isLoading ? (
              <ActivityIndicator style={styles.loading} />
            ) : lotsQ.isError ? (
              <Text style={styles.emptyText}>Partiler alınamadı: {(lotsQ.error as Error).message}</Text>
            ) : searching ? (
              <Text style={styles.emptyText}>Aramayla eşleşen parti yok.</Text>
            ) : null
          }
        />
      </View>

      <BottomActionBar
        above={triggerHint}
        actions={barActionsFor(
          [
            {
              key: 'yeni-cuval',
              icon: 'plus-box',
              label: 'Yeni Çuval',
              disabled: newSack.pending,
              onPress: newSack.open,
              accessibilityLabel: 'Partisiz havuzda yeni çuval aç',
            },
            {
              key: 'yeni-parti',
              icon: 'folder-plus-outline',
              label: 'Yeni Parti',
              disabled: createLot.creating,
              onPress: createLot.askCreate,
              accessibilityLabel: 'Yeni sevk partisi oluştur',
            },
            { key: 'okut', icon: 'barcode-scan', label: 'Okut', onPress: openScan, accessibilityLabel: 'Çuval ya da top okut, carisine git' },
            // Masaüstü parti listesi başlığındaki "Sevkiyatlar" — bu cariye süzülü geçmiş.
            { key: 'sevkiyatlar', icon: 'history', label: 'Sevkiyatlar', onPress: () => nav.navigate('SevkiyatGecmisi', { customerId, customerName }) },
          ],
          hardware,
        )}
      />
      {scanModal}
      {createLot.dialog}
    </ScreenChrome>
  );
}

/** Parti arama kutusu (yalnız 6+ partide, `showLotSearch`). Sıra sabit: en yeni üstte. */
function LotSearch(p: { query: string; onQuery: (v: string) => void }) {
  return (
    <TextInput
      mode="outlined"
      outlineStyle={searchOutlineStyle}
      dense
      placeholder={LOT_SEARCH_PLACEHOLDER}
      value={p.query}
      onChangeText={p.onQuery}
      left={<TextInput.Icon icon="magnify" />}
      right={p.query ? <TextInput.Icon icon="close" onPress={() => p.onQuery('')} /> : undefined}
      style={styles.search}
      testID="lot-search"
    />
  );
}

const styles = StyleSheet.create({
  listWrap: { flex: 1 },
  listContent: { padding: spacing.md, paddingBottom: spacing.xxl },
  row: {
    minHeight: 64,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    justifyContent: 'center',
  },
  poolRow: {
    minHeight: 56,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.amber[500],
    backgroundColor: palette.amber[50],
    marginBottom: spacing.sm,
  },
  poolInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  poolName: { flex: 1, fontSize: typography.size.base, fontWeight: typography.weight.bold, color: colors.text },
  poolMeta: { fontSize: typography.size.sm, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  rowText: { flex: 1 },
  rowName: { fontSize: typography.size.lg, fontWeight: typography.weight.bold, color: colors.text },
  rowNameDim: { color: colors.textSecondary },
  rowMeta: { fontSize: typography.size.sm, color: colors.textSecondary, marginTop: 2 },
  rowNote: { fontSize: typography.size.xs, color: colors.textMuted, fontStyle: 'italic', marginTop: 2 },
  search: { marginBottom: spacing.sm },
  loading: { marginTop: spacing.xxl },
  emptyText: { fontSize: typography.size.sm, color: colors.textMuted, marginVertical: spacing.md, textAlign: 'center' },
});
