import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import PickerModal, { type PickerOption } from '../../../components/PickerModal';
import { customerService } from '../../../services/customer.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { kurCustomerView, kurHeadline } from './sevkKur';

// =============================================================================
// Sevkiyat Kur müşteri kartı — masaüstü `CreateShipmentDialog` "Müşteri" alanı: çuvallar bir
// cariye bağlıysa KİLİTLİ (yalnız ad), değilse (müşterisiz çuvallar) operatör seçer.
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

/** Tek satır başlık: "DECO HOME · Partisiz çuvallar" — seçilebilir cari dokunulunca seçici açar. */
export function KurCustomerCard(p: KurCustomerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { options, loading } = useCustomerOptions(open, search);
  const v = kurCustomerView({ conflict: p.conflict, pickable: p.pickable, customerName: p.customerName, customerId: null });
  const rest = kurHeadline([p.branchName, p.lotName]);
  const line = (
    <View style={styles.kv}>
      <Icon
        source={v.head === 'conflict' ? 'account-multiple-remove' : v.head === 'pick' ? 'account-search' : 'account'}
        size={18}
        color={v.head === 'conflict' ? colors.danger : colors.brand}
      />
      <Text style={styles.line} numberOfLines={1}>
        <Text style={[styles.name, v.head === 'conflict' && styles.conflict, v.head === 'pick' && !p.customerName && styles.placeholder]}>{v.label}</Text>
        {rest ? <Text style={styles.rest}> · {rest}</Text> : null}
      </Text>
      {v.head === 'pick' && <Icon source="chevron-right" size={20} color={colors.textMuted} />}
    </View>
  );
  return (
    <View testID="sevk-kur-customer">
      {v.head === 'pick' ? (
        <TouchableRipple
          onPress={() => setOpen(true)}
          style={styles.pick}
          accessibilityRole="button"
          accessibilityLabel={p.customerName ? `Müşteri: ${p.customerName}, değiştirmek için dokun` : 'Hedef müşteri seç'}
          testID="sevk-kur-customer-pick"
        >
          {line}
        </TouchableRipple>
      ) : (
        line
      )}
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
  pick: { minHeight: 44, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm },
  kv: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  line: { flex: 1 },
  name: { fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  rest: { fontSize: typography.size.sm, color: colors.textSecondary },
  placeholder: { color: colors.brand },
  conflict: { color: colors.danger },
});
