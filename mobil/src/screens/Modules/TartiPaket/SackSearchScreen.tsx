import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { searchOutlineStyle } from '../../../components/searchField';
import ScreenChrome from '../../../components/ScreenChrome';
import BottomActionBar, { type BottomAction } from '../../../components/BottomActionBar';
import PickerModal from '../../../components/PickerModal';
import { packingService, type SackSearchRow } from '../../../services/packing.service';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { useManualRefresh } from '../../../hooks/useManualRefresh';
import { usePullRefresh } from '../../../components/usePullRefresh';
import type { MainStackParamList } from '../../../navigation/types';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { useSevkScanJump } from './useSevkScanJump';
import { barActionsFor } from './scanBarUi';
import { SackFilterSheet } from './SackFilterSheet';
import { SackSearchRowView } from './SackSearchRowView';
import { useOpenCustomerlessSack } from './MusterisizCuvalScreen';
import { customerlessListKeys } from './musterisizCuval';
import { useSackSearchBulk } from './useSackSearchBulk';
import {
  CUSTOMERLESS,
  EMPTY_FILTERS,
  SACK_SORTS,
  activeFilterCount,
  buildSackSearchQuery,
  filterChips,
  isSelectableRow,
  removeChip,
  sackRowTarget,
  searchBarKeys,
  sackTotalText,
  type SackFilters,
  type SackSortKey,
} from './sackSearch';

// =============================================================================
// TÜM ÇUVALLAR — masaüstü `SacksListView` ikizi (`GET /shipping/sack-search`). Cari seçmeden
// bütün çuvallar; `customerless` parametresiyle açılınca "Müşterisiz çuvallar (genel stok)"
// (`filter[customerId]=none`, kilitli). Süzme + sıralama + cursor SUNUCUDA; süzgeçler tek
// "Filtre (n)" sayfasında, etkinler liste üstünde çip (dokun → kalkar). Satır → çuvalın carisi +
// partisi içindeki Paketleme; sevkiyattaki çuval → sevkiyat detayı; müşterisiz → müşterisiz çuval çalışma alanı.
// =============================================================================

const PAGE_SIZE = 50;

function useSackList(filters: SackFilters, customerId: string | null, search: string, sort: SackSortKey) {
  const q = useInfiniteQuery({
    queryKey: ['sack-search', 'list', filters, customerId, search, sort],
    queryFn: ({ pageParam }) =>
      packingService.searchSacks(
        buildSackSearchQuery({ filters, customerId, search, sort, cursor: pageParam, limit: PAGE_SIZE, withTotal: pageParam === null }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.pagination.hasMore ? last.pagination.nextCursor : null),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const rows = useMemo(() => (q.data?.pages ?? []).flatMap((p) => p.data), [q.data]);
  // Toplam yalnız İLK sayfada gelir (sonraki sayfalar sayım sorgusu atmaz).
  const totalText = sackTotalText(q.data?.pages[0]?.pagination.totalEstimate);
  return { q, rows, totalText };
}

export default function SackSearchScreen() {
  usePortraitLock(useDeviceType() === 'phone');
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const customerless = useRoute<RouteProp<MainStackParamList, 'SackSearch'>>().params?.customerless === true;
  const customerId = customerless ? CUSTOMERLESS : null;
  const { openScan, scanModal, hardware, triggerHint } = useSevkScanJump();
  const [search, setSearch] = useState('');
  const terim = useDebouncedValue(search, 300).trim();
  const [filters, setFilters] = useState<SackFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SackSortKey>('new');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const openSack = useOpenCustomerlessSack();
  const { q, rows, totalText } = useSackList(filters, customerId, terim, sort);
  // Seçim süzgeç/arama/sıralama değişince sıfırlanır; listeden düşen çuval seçimden de düşer.
  const bulk = useSackSearchBulk({ rows, selKey: JSON.stringify([filters, terim, sort, customerId]), onChanged: () => void q.refetch() });
  const n = activeFilterCount(filters);
  const sortLabel = SACK_SORTS.find((s) => s.key === sort)?.label ?? '';
  const baseKeys = searchBarKeys({ selecting: bulk.selecting, lotMode: bulk.lotMode });
  // Müşterisiz kovada seçim yokken "Yeni Çuval" (müşterisiz çuval açılır, çalışma alanına geçilir).
  const barKeys = customerless ? customerlessListKeys(bulk.selecting, baseKeys) : baseKeys;
  const allActions: BottomAction[] = [
    { key: 'okut', icon: 'barcode-scan', label: 'Okut', onPress: openScan, accessibilityLabel: 'Çuval ya da top okut, carisine git' },
    { key: 'filtre', icon: 'filter-variant', label: n > 0 ? `Filtre (${n})` : 'Filtre', onPress: () => setFilterOpen(true) },
    { key: 'sirala', icon: 'sort', label: sortLabel, accessibilityLabel: `Sıralama: ${sortLabel}`, onPress: () => setSortOpen(true) },
    { key: 'yeni-cuval', icon: 'plus-box', label: 'Yeni Çuval', disabled: openSack.isPending, onPress: () => openSack.mutate() },
    ...bulk.actions,
  ];

  const openRow = (s: SackSearchRow) => {
    const t = sackRowTarget(s);
    if (t.kind === 'packing') nav.navigate('Paketleme', t.params);
    else if (t.kind === 'shipment') nav.navigate('SevkiyatDetay', { shipmentId: t.shipmentId, shipmentNo: t.shipmentNo });
    else nav.navigate('MusterisizCuval', { sackId: t.sackId, sackNo: t.sackNo });
  };

  return (
    <ScreenChrome
      title={customerless ? 'Müşterisiz çuvallar' : 'Tüm Çuvallar'}
      subtitle={customerless ? 'Genel stok' : undefined}
      hidePlaceChip
      onStepBack={() => nav.goBack()}
    >
      <View style={styles.top}>
        <TextInput
          mode="outlined"
          outlineStyle={searchOutlineStyle}
          dense
          value={search}
          onChangeText={setSearch}
          placeholder="Çuval no, cari ya da sevkiyat no…"
          left={<TextInput.Icon icon="magnify" />}
          right={search ? <TextInput.Icon icon="close" onPress={() => setSearch('')} /> : null}
          style={styles.searchBox}
          autoCorrect={false}
        />
        <FilterChips filters={filters} onRemove={(k) => setFilters((f) => removeChip(f, k))} />
        <CountRow totalText={totalText} bulk={bulk} />
      </View>
      <SackListBody q={q} rows={rows} bulk={bulk} terim={terim} filters={filters} onRow={openRow} onDispatchedScope={() => setFilters((f) => ({ ...f, scope: 'DISPATCHED' }))} />
      <BottomActionBar
        above={bulk.hint ? <Text style={styles.barHint}>{bulk.hint}</Text> : triggerHint}
        actions={barActionsFor(allActions.filter((a) => barKeys.includes(a.key)), hardware)}
      />
      {scanModal}
      {bulk.overlays}
      <SackFilterSheet visible={filterOpen} value={filters} onDismiss={() => setFilterOpen(false)} onApply={(f) => { setFilters(f); setFilterOpen(false); }} />
      <PickerModal
        visible={sortOpen}
        title="Sırala"
        options={SACK_SORTS.map((s) => ({ value: s.key, label: s.label }))}
        selectedValue={sort}
        onSelect={(v) => { setSort(v as SackSortKey); setSortOpen(false); }}
        onDismiss={() => setSortOpen(false)}
      />
    </ScreenChrome>
  );
}

function FilterChips({ filters, onRemove }: { filters: SackFilters; onRemove: (k: ReturnType<typeof filterChips>[number]['key']) => void }) {
  const chips = filterChips(filters);
  if (chips.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
      {chips.map((c) => (
        <TouchableRipple key={c.key} onPress={() => onRemove(c.key)} style={styles.chip} accessibilityRole="button" accessibilityLabel={`${c.label} süzgecini kaldır`}>
          <View style={styles.chipInner}>
            <Text style={styles.chipText}>{c.label}</Text>
            <Icon source="close" size={16} color={colors.brand} />
          </View>
        </TouchableRipple>
      ))}
    </ScrollView>
  );
}

type Bulk = ReturnType<typeof useSackSearchBulk>;

/**
 * Sabit yükseklikli sayı satırı (liste kaymaz): seçim yokken sunucunun toplamı "N çuval", seçim
 * varken AYNI satır "3 seçili · 612,4 m · 172 kg" + Temizle · Tümünü seç (parti içi şerit kalıbı).
 */
function CountRow({ totalText, bulk }: { totalText: string | null; bulk: Bulk }) {
  const text = bulk.stripText ?? totalText;
  if (!text) return null;
  return (
    <View style={styles.countRow}>
      <Text style={[styles.total, bulk.selecting && styles.totalSel]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} testID="sack-search-total">
        {text}
      </Text>
      {bulk.selecting ? (
        <>
          <Button compact onPress={bulk.clear} style={styles.link} testID="sack-search-clear">Temizle</Button>
          {!bulk.allSelected ? (
            <Button compact onPress={bulk.selectAll} style={styles.link} testID="sack-search-all">Tümünü seç</Button>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function SackListBody(p: {
  q: ReturnType<typeof useSackList>['q'];
  rows: SackSearchRow[];
  bulk: Bulk;
  terim: string;
  filters: SackFilters;
  onRow: (s: SackSearchRow) => void;
  onDispatchedScope: () => void;
}) {
  const { q, rows } = p;
  // Listeyi aşağı çekince liste yenilenir (bu ekranın başlığında yenile düğmesi yok).
  const refreshControl = usePullRefresh(useManualRefresh(() => q.refetch(), 'Çuvallar güncellendi'));
  // Masaüstü "Sevk edilmişlerde ara" ipucu: varsayılan kapsam sevk edilmişleri göstermez.
  const dispatchedHint = !q.isLoading && !q.isError && p.terim.length > 0 && rows.length === 0 && p.filters.scope !== 'DISPATCHED' && p.filters.scope !== 'ALL';
  const empty = q.isLoading ? (
    <ActivityIndicator style={styles.loading} />
  ) : q.isError ? (
    // Sunucu mesajı AYNEN (tanınmayan süzgeç 400 dahil).
    <View style={styles.errorBox}>
      <Text style={styles.emptyText}>Çuval listesi alınamadı: {(q.error as Error).message}</Text>
      <Button mode="outlined" onPress={() => void q.refetch()}>Tekrar dene</Button>
    </View>
  ) : dispatchedHint ? (
    <View style={styles.hint}>
      <Text style={styles.hintText}>Bu kapsamda sonuç yok — aradığınız çuval sevk edilmiş olabilir. Liste varsayılan olarak depodaki ve planlı sevkiyattaki çuvalları gösterir.</Text>
      <Button mode="outlined" onPress={p.onDispatchedScope}>Sevk Edilmiş kapsamında göster</Button>
    </View>
  ) : (
    <Text style={styles.emptyText}>Filtrelerle eşleşen çuval yok.</Text>
  );
  return (
    <View style={styles.listWrap}>
      <FlashList
        data={rows}
        keyExtractor={(s) => s.id}
        extraData={p.bulk.selected}
        renderItem={({ item }) => (
          <SackSearchRowView
            sack={item}
            onPress={() => p.onRow(item)}
            select={isSelectableRow(item) ? { selected: p.bulk.selected.has(item.id), onToggle: () => p.bulk.toggle(item.id) } : null}
          />
        )}
        contentContainerStyle={styles.listContent}
        refreshControl={refreshControl}
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
        }}
        ListEmptyComponent={empty}
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={styles.loading} /> : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.appBg },
  searchBox: { backgroundColor: colors.surface },
  chipRow: { gap: spacing.xs, paddingTop: spacing.xs },
  chip: { minHeight: 48, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.brand, backgroundColor: colors.brandSoft },
  chipInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md },
  chipText: { fontSize: typography.size.sm, color: colors.brand, fontWeight: '700' },
  countRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  total: { flex: 1, fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  totalSel: { color: colors.brand },
  link: { minHeight: 48, justifyContent: 'center' },
  barHint: { fontSize: typography.size.sm, fontWeight: '700', color: colors.warningText, textAlign: 'center', paddingVertical: spacing.xs },
  listWrap: { flex: 1 },
  // flexGrow: boş listede de çek-bırak çalışsın.
  listContent: { flexGrow: 1, padding: spacing.md, paddingBottom: spacing.xxl },
  loading: { marginTop: spacing.xxl },
  emptyText: { fontSize: typography.size.sm, color: colors.textMuted, marginVertical: spacing.md, textAlign: 'center' },
  errorBox: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  hint: { gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: palette.blue[100], backgroundColor: colors.surface },
  hintText: { fontSize: typography.size.sm, color: colors.textSecondary },
});
