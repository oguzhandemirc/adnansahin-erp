import React, { memo, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { ActivityIndicator, Icon, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import { packingService, type OpenOrder } from '../../../services/packing.service';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { searchOutlineStyle } from '../../../components/searchField';
import { colors, radius, spacing, typography } from '../../../theme';
import { orderRowText, orderSectionTitle } from './sevkKur';

// =============================================================================
// Sevkiyat Kur — SİPARİŞ listesi (masaüstü `ShipmentOrderSelect`). "Siparişsiz devam et"
// anahtarı YOK (2026-12-02): işaret yoksa sevk siparişsiz gider (gövde `orderless` koyar).
// Kur ekranının TEK kaydırıcısıdır: üst bölüm (`header`) liste başlığı olarak çizilir, satırlar
// FlashList ile sanallaştırılır (çok sipariş). Arama SUNUCUDA (`open-orders` 300'de keser —
// istemcide süzmek "sonuç yok" yalanı üretir); seçim aramadan bağımsız yaşar.
// =============================================================================

interface Props {
  customerId: string;
  branchId: string | null;
  selectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** Liste üstünde kayan bölüm (cari satırı, çuval adedi, yön). */
  header: React.ReactElement;
  /** Alt çubuğun altında kalmasın diye liste sonu boşluğu. */
  bottomInset?: number;
}

const OrderRow = memo(function OrderRow({ o, checked, onToggle }: { o: OpenOrder; checked: boolean; onToggle: (id: string) => void }) {
  const t = orderRowText(o);
  return (
    <TouchableRipple
      onPress={() => onToggle(o.order.id)}
      style={[styles.row, checked && styles.rowChecked]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      testID={`order-${o.order.id}`}
    >
      <View style={styles.rowInner}>
        <Icon source={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={checked ? colors.brand : colors.textSecondary} />
        <View style={styles.flex}>
          <Text style={styles.meta} numberOfLines={1}>
            <Text style={styles.orderNo}>{o.order.orderNumber}</Text>  {t.meta}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {t.detail}
          </Text>
        </View>
      </View>
    </TouchableRipple>
  );
});

function useOpenOrders(customerId: string, branchId: string | null, term: string) {
  return useQuery({
    queryKey: ['packing', 'open-orders', customerId, branchId, term],
    queryFn: () => packingService.listOpenOrders({ customerId, branchId, search: term || undefined }),
    staleTime: 15_000,
  });
}

export function SevkKurOrders({ customerId, branchId, selectedIds, onToggle, header, bottomInset = 0 }: Props) {
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 250);
  const q = useOpenOrders(customerId, branchId, term);
  const orders = useMemo(() => q.data?.data ?? [], [q.data]);
  const hiddenSelected = useMemo(() => {
    const visible = new Set(orders.map((o) => o.order.id));
    return [...selectedIds].filter((id) => !visible.has(id)).length;
  }, [orders, selectedIds]);

  const listHeader = (
    <View style={styles.header}>
      {header}
      <Text style={styles.title}>{orderSectionTitle(selectedIds.size)}</Text>
      <TextInput
        mode="outlined"
        dense
        placeholder="Sipariş no, kumaş veya renk ara…"
        value={search}
        onChangeText={setSearch}
        outlineStyle={searchOutlineStyle}
        left={<TextInput.Icon icon="magnify" />}
        right={search ? <TextInput.Icon icon="close" onPress={() => setSearch('')} /> : undefined}
        style={styles.search}
      />
      {hiddenSelected > 0 && <Text style={styles.hidden}>{hiddenSelected} seçili sipariş aramanın dışında — seçim duruyor.</Text>}
    </View>
  );
  const empty = q.isLoading ? (
    <ActivityIndicator style={styles.loading} />
  ) : (
    <Text style={styles.empty}>
      {q.isError
        ? `Açık siparişler alınamadı: ${(q.error as Error).message}`
        : term
          ? `"${term}" ile eşleşen açık sipariş yok.`
          : 'Açık sipariş yok — sevk siparişsiz gider.'}
    </Text>
  );

  return (
    <FlashList
      data={orders}
      keyExtractor={(o) => o.order.id}
      extraData={selectedIds}
      renderItem={({ item }) => <OrderRow o={item} checked={selectedIds.has(item.order.id)} onToggle={onToggle} />}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={empty}
      contentContainerStyle={{ ...styles.content, paddingBottom: spacing.xl + bottomInset }}
      keyboardShouldPersistTaps="handled"
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  header: { gap: spacing.sm, marginBottom: spacing.xs },
  title: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.xs },
  search: { backgroundColor: colors.surface },
  loading: { marginVertical: spacing.md },
  empty: { fontSize: typography.size.xs, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.md },
  hidden: { fontSize: typography.size.xs, color: colors.warningText },
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: spacing.xs, backgroundColor: colors.surface },
  rowChecked: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, height: 52 },
  orderNo: { fontFamily: 'monospace', fontWeight: '700', color: colors.text },
  meta: { fontSize: typography.size.xs, color: colors.textSecondary },
});
