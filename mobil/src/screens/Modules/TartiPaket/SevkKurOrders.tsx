import React, { useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { ActivityIndicator, Button, Icon, Switch, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { orderListView, orderSectionTitle } from './sevkKur';
import { useQuery } from '@tanstack/react-query';
import { packingService, type OpenOrder } from '../../../services/packing.service';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { useShippingOrderRequirement } from '../../../hooks/useFeatureFlags';
import { colors, radius, spacing, typography } from '../../../theme';

// =============================================================================
// Sevkiyat Kur — SİPARİŞ bölümü (masaüstü `ShipmentOrderSelect` + "Siparişsiz devam
// et" kutusu). Çoklu seçim; arama SUNUCUDA (`open-orders` 300'de keser — istemcide
// süzmek "sonuç yok" yalanı üretir). Seçim aramadan bağımsız yaşar; arama dışında
// kalan seçim sayıyla söylenir.
// =============================================================================

const fmtM = (n: number) => `${Math.round(Number(n))}m`;
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

interface Props {
  customerId: string;
  branchId: string | null;
  orderless: boolean;
  onOrderless: (v: boolean) => void;
  selectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

function OrderRow({ o, checked, onToggle }: { o: OpenOrder; checked: boolean; onToggle: () => void }) {
  const openSum = o.lines.reduce((s, l) => s + Math.max(0, Number(l.openQty)), 0);
  const names = o.lines
    .slice(0, 2)
    .map((l) => `${l.item.name}${l.color ? ` · ${l.color.name}` : ''}`)
    .join(' · ');
  return (
    <TouchableRipple
      onPress={onToggle}
      style={[styles.row, checked && styles.rowChecked]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      testID={`order-${o.order.id}`}
    >
      <View style={styles.rowInner}>
        <Icon source={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={checked ? colors.brand : colors.textSecondary} />
        <View style={styles.flex}>
          <Text style={styles.orderNo}>{o.order.orderNumber}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {o.lines.length} kalem · {fmtM(openSum)} açık{o.order.deadline ? ` · termin ${fmtDate(o.order.deadline)}` : ''}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {names}
            {o.lines.length > 2 ? ` +${o.lines.length - 2}` : ''}
          </Text>
        </View>
      </View>
    </TouchableRipple>
  );
}

function OrderList({ customerId, branchId, selectedIds, onToggle }: Omit<Props, 'orderless' | 'onOrderless'>) {
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 250);
  const q = useQuery({
    queryKey: ['packing', 'open-orders', customerId, branchId, term],
    queryFn: () => packingService.listOpenOrders({ customerId, branchId, search: term || undefined }),
    staleTime: 15_000,
  });
  const orders = useMemo(() => q.data?.data ?? [], [q.data]);
  const visible = new Set(orders.map((o) => o.order.id));
  const hiddenSelected = [...selectedIds].filter((id) => !visible.has(id)).length;
  // Açık durum aramaya bağlı: yeni arama terimi yine "ilk 3 + devamı" ile başlar.
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const expanded = expandedFor === term;
  // Seçililer üstte ve hep görünür; seçilmemişlerden kapalıyken en çok 3 (`orderListView`).
  const view = orderListView(orders, selectedIds, expanded);

  return (
    <View>
      <TextInput
        mode="outlined"
        dense
        placeholder="Sipariş no, kumaş veya renk ara…"
        value={search}
        onChangeText={setSearch}
        left={<TextInput.Icon icon="magnify" />}
        right={search ? <TextInput.Icon icon="close" onPress={() => setSearch('')} /> : undefined}
        style={styles.search}
      />
      {q.isLoading ? (
        <ActivityIndicator style={styles.loading} />
      ) : q.isError ? (
        <Text style={styles.empty}>Açık siparişler alınamadı: {(q.error as Error).message}</Text>
      ) : orders.length === 0 ? (
        <Text style={styles.empty}>
          {term ? `"${term}" ile eşleşen açık sipariş yok — aramayı temizleyin.` : 'Bu müşterinin açık siparişi yok — siparişsiz devam edin.'}
        </Text>
      ) : (
        view.rows.map((o) => <OrderRow key={o.order.id} o={o} checked={selectedIds.has(o.order.id)} onToggle={() => onToggle(o.order.id)} />)
      )}
      {!q.isLoading && view.toggleLabel && (
        <Button
          mode="text"
          compact
          icon={expanded ? 'chevron-up' : 'chevron-down'}
          onPress={() => setExpandedFor(expanded ? null : term)}
          testID="orders-toggle"
        >
          {view.toggleLabel}
        </Button>
      )}
      {hiddenSelected > 0 && (
        <Text style={styles.hidden}>{hiddenSelected} seçili sipariş aramanın dışında kaldı — seçim duruyor ve sevkiyata yazılacak.</Text>
      )}
    </View>
  );
}

export function SevkKurOrders(p: Props) {
  const requirement = useShippingOrderRequirement();
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{orderSectionTitle(p.selectedIds.size, p.orderless)}</Text>
      <TouchableRipple onPress={() => p.onOrderless(!p.orderless)} accessibilityRole="switch" accessibilityState={{ checked: p.orderless }}>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Siparişsiz devam et (mal hiçbir siparişe sayılmaz)</Text>
          <Switch value={p.orderless} onValueChange={p.onOrderless} color={colors.brand} />
        </View>
      </TouchableRipple>
      {requirement === 'block' && !p.orderless && p.selectedIds.size === 0 && (
        <Text style={styles.block}>
          Bu kurulumda sevkiyat siparişe bağlanmalı — sipariş seçin ya da siparişsiz sevk niyetini beyan edin.
        </Text>
      )}
      {!p.orderless && <OrderList customerId={p.customerId} branchId={p.branchId} selectedIds={p.selectedIds} onToggle={p.onToggle} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface },
  title: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary, marginBottom: spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  switchLabel: { flex: 1, fontSize: typography.size.sm, fontWeight: '600', color: colors.text },
  block: { fontSize: typography.size.xs, color: colors.warningText, marginBottom: spacing.sm },
  search: { marginVertical: spacing.sm },
  loading: { marginVertical: spacing.md },
  empty: { fontSize: typography.size.xs, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.md },
  hidden: { fontSize: typography.size.xs, color: colors.warningText, marginTop: spacing.sm },
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: spacing.xs },
  rowChecked: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, minHeight: 56 },
  orderNo: { fontFamily: 'monospace', fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  meta: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: 1 },
});
