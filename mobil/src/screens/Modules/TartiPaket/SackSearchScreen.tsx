import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import ScreenChrome from '../../../components/ScreenChrome';
import BottomActionBar from '../../../components/BottomActionBar';
import PickerModal from '../../../components/PickerModal';
import { packingService, type SackSearchRow } from '../../../services/packing.service';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import type { MainStackParamList } from '../../../navigation/types';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import { useSevkScanJump } from './useSevkScanJump';
import { barActionsFor } from './scanBarUi';
import { SackFilterSheet } from './SackFilterSheet';
import { SackSearchRowView } from './SackSearchRowView';
import { ReassignCustomerSheet, type ReassignJob } from './ReassignCustomerSheet';
import {
  CUSTOMERLESS,
  EMPTY_FILTERS,
  SACK_SORTS,
  activeFilterCount,
  buildSackSearchQuery,
  filterChips,
  removeChip,
  sackRowTarget,
  sackTotalText,
  type SackFilters,
  type SackSortKey,
} from './sackSearch';

// =============================================================================
// TÜM ÇUVALLAR — masaüstü `SacksListView` ikizi (`GET /shipping/sack-search`). Cari seçmeden
// bütün çuvallar; `customerless` parametresiyle açılınca "Müşterisiz çuvallar (genel stok)"
// (`filter[customerId]=none`, kilitli). Süzme + sıralama + cursor SUNUCUDA; süzgeçler tek
// "Filtre (n)" sayfasında, etkinler liste üstünde çip (dokun → kalkar). Satır → çuvalın carisi +
// partisi içindeki Paketleme; sevkiyattaki çuval → sevkiyat detayı; müşterisiz → cari ata.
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
  const [reassign, setReassign] = useState<ReassignJob | null>(null);
  const { q, rows, totalText } = useSackList(filters, customerId, terim, sort);
  const n = activeFilterCount(filters);
  const sortLabel = SACK_SORTS.find((s) => s.key === sort)?.label ?? '';

  const openRow = (s: SackSearchRow) => {
    const t = sackRowTarget(s);
    if (t.kind === 'packing') nav.navigate('Paketleme', t.params);
    else if (t.kind === 'shipment') nav.navigate('SevkiyatDetay', { shipmentId: t.shipmentId, shipmentNo: t.shipmentNo });
    else setReassign({ sackId: t.sackId, sackNo: t.sackNo, customerId: null, customerName: null, branchId: null });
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
        {totalText ? (
          <Text style={styles.total} testID="sack-search-total">
            {totalText}
          </Text>
        ) : null}
      </View>
      <SackListBody q={q} rows={rows} terim={terim} filters={filters} onRow={openRow} onDispatchedScope={() => setFilters((f) => ({ ...f, scope: 'DISPATCHED' }))} />
      <BottomActionBar
        above={triggerHint}
        actions={barActionsFor(
          [
            { key: 'okut', icon: 'barcode-scan', label: 'Okut', onPress: openScan, accessibilityLabel: 'Çuval ya da top okut, carisine git' },
            { key: 'filtre', icon: 'filter-variant', label: n > 0 ? `Filtre (${n})` : 'Filtre', onPress: () => setFilterOpen(true) },
            { key: 'sirala', icon: 'sort', label: sortLabel, accessibilityLabel: `Sıralama: ${sortLabel}`, onPress: () => setSortOpen(true) },
          ],
          hardware,
        )}
      />
      {scanModal}
      <SackFilterSheet visible={filterOpen} value={filters} onDismiss={() => setFilterOpen(false)} onApply={(f) => { setFilters(f); setFilterOpen(false); }} />
      <PickerModal
        visible={sortOpen}
        title="Sırala"
        options={SACK_SORTS.map((s) => ({ value: s.key, label: s.label }))}
        selectedValue={sort}
        onSelect={(v) => { setSort(v as SackSortKey); setSortOpen(false); }}
        onDismiss={() => setSortOpen(false)}
      />
      <ReassignCustomerSheet job={reassign} onDismiss={() => setReassign(null)} onDone={() => void q.refetch()} />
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

function SackListBody(p: {
  q: ReturnType<typeof useSackList>['q'];
  rows: SackSearchRow[];
  terim: string;
  filters: SackFilters;
  onRow: (s: SackSearchRow) => void;
  onDispatchedScope: () => void;
}) {
  const { q, rows } = p;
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
        renderItem={({ item }) => <SackSearchRowView sack={item} onPress={() => p.onRow(item)} />}
        contentContainerStyle={styles.listContent}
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
  total: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary, paddingTop: spacing.xs, fontVariant: ['tabular-nums'] },
  listWrap: { flex: 1 },
  listContent: { padding: spacing.md, paddingBottom: spacing.xxl },
  loading: { marginTop: spacing.xxl },
  emptyText: { fontSize: typography.size.sm, color: colors.textMuted, marginVertical: spacing.md, textAlign: 'center' },
  errorBox: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg },
  hint: { gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: palette.blue[100], backgroundColor: colors.surface },
  hintText: { fontSize: typography.size.sm, color: colors.textSecondary },
});
