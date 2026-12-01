import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import PickerModal, { type PickerOption } from '../../../components/PickerModal';
import { customerService } from '../../../services/customer.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { kurCustomerView } from './sevkKur';

// =============================================================================
// Sevkiyat Kur müşteri kartı — masaüstü `CreateShipmentDialog` "Müşteri" alanı: çuvallar bir
// cariye bağlıysa KİLİTLİ ("çuvaldan · kilitli"), değilse (müşterisiz çuvallar) operatör seçer.
// Seçici doğrudan modal açar (combobox yok): `PickerModal` + sunucu araması (ReassignCustomer
// emsali). Müşterisiz seçenek YOK: sevkiyatın müşterisi zorunludur (çuvalınki değil).
// =============================================================================

export interface KurCustomerProps {
  customerName: string | null;
  /** Müşteri ekranda seçilebilir (kilitli değil). */
  pickable: boolean;
  /** Çuvallar farklı carilere ait (masaüstü çakışması). */
  conflict: boolean;
  onPick: (c: { id: string; name: string }) => void;
  lotName: string | null;
  branchName: string | null;
}

function useCustomerOptions(open: boolean, search: string): { options: PickerOption[]; loading: boolean } {
  const q = useQuery({
    queryKey: ['customers', 'sevk-kur', search],
    queryFn: () => customerService.getAll({ page: 1, pageSize: 50, sortBy: 'name', sortOrder: 'asc', search: search || undefined }),
    enabled: open,
  });
  return { options: (q.data?.data ?? []).map((c) => ({ value: c.id, label: c.name, sublabel: c.code })), loading: q.isLoading };
}

export function KurCustomerCard(p: KurCustomerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { options, loading } = useCustomerOptions(open, search);
  const v = kurCustomerView({ conflict: p.conflict, pickable: p.pickable, customerName: p.customerName, customerId: null });
  const head = v.head === 'conflict' ? (
    <View style={styles.kv}>
      <Icon source="account-multiple-remove" size={18} color={colors.danger} />
      <Text style={[styles.kvValue, styles.conflict]} numberOfLines={1}>{v.label}</Text>
      <Text style={styles.kvTag}>{v.tag}</Text>
    </View>
  ) : v.head === 'pick' ? (
    <TouchableRipple
      onPress={() => setOpen(true)}
      style={styles.pick}
      accessibilityRole="button"
      accessibilityLabel={p.customerName ? `Müşteri: ${p.customerName}, değiştirmek için dokun` : 'Hedef müşteri seç'}
      testID="sevk-kur-customer-pick"
    >
      <View style={styles.kv}>
        <Icon source="account-search" size={20} color={colors.brand} />
        <Text style={[styles.kvValue, !p.customerName && styles.placeholder]} numberOfLines={1}>
          {v.label}
        </Text>
        <Icon source="chevron-right" size={22} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  ) : (
    <View style={styles.kv}>
      <Icon source="account" size={18} color={colors.brand} />
      <Text style={styles.kvValue} numberOfLines={1}>{v.label}</Text>
      <Text style={styles.kvTag}>{v.tag}</Text>
    </View>
  );
  return (
    <View style={styles.box} testID="sevk-kur-customer">
      {head}
      {p.branchName ? <Text style={styles.kvSub}>Şube: {p.branchName}</Text> : null}
      {p.lotName ? <Text style={styles.kvSub}>Parti: {p.lotName}</Text> : null}
      <PickerModal
        visible={open}
        title="Müşteri Seç"
        options={options}
        selectedValue={undefined}
        loading={loading}
        paginated
        searchValue={search}
        onSearchSubmit={setSearch}
        onSelect={(value) => {
          const o = options.find((x) => x.value === value);
          if (o) p.onPick({ id: o.value, name: o.label });
          setOpen(false);
        }}
        onDismiss={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface },
  pick: { minHeight: 48, justifyContent: 'center', borderRadius: radius.sm },
  kv: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  kvValue: { flex: 1, fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  placeholder: { color: colors.brand },
  conflict: { color: colors.danger },
  kvTag: { fontSize: typography.size.xs, color: colors.textMuted },
  kvSub: { fontSize: typography.size.sm, color: colors.textSecondary, marginTop: spacing.xs },
});
