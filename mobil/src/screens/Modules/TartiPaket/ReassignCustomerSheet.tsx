import React, { useEffect, useState } from 'react';
import { Button } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModuleSheet, { SheetField } from '../../../components/ModuleSheet';
import PickerModal, { type PickerOption } from '../../../components/PickerModal';
import { packingService } from '../../../services/packing.service';
import { customerService } from '../../../services/customer.service';
import { isWorkSessionLost } from '../../../services/api';
import { CUSTOMERLESS_LABEL, CUSTOMERLESS_VALUE, REASSIGN_DESCRIPTION, REASSIGN_TITLE, buildReassignBody, reassignToast } from './sackOps';

// =============================================================================
// "Cariyi değiştir" — masaüstü `ReassignCustomerDialog` ikizi. Cari seçici doğrudan modal açar
// (combobox yok; mobil cari arama kalıbı: `PickerModal` + sunucu araması, HizliSipariş emsali).
// "Müşterisiz (genel stok)" sabit üst satırdır. Şube seçici YOK (fabrikada şube kapalı): cari
// değişmezse mevcut şube korunur, değişirse düşer (`buildReassignBody`). Yeni carinin etiket
// şablonu farklıysa sunucu `labelsStale` döner → uyarı.
// =============================================================================

export interface ReassignJob {
  sackId: string;
  sackNo: string;
  customerId: string | null;
  customerName: string | null;
  branchId: string | null;
}

export function ReassignCustomerSheet({ job, onDismiss, onDone }: { job: ReassignJob | null; onDismiss: () => void; onDone: () => void }) {
  const [picked, setPicked] = useState<{ id: string | null; name: string | null }>({ id: null, name: null });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (job) {
      setPicked({ id: job.customerId, name: job.customerName });
      setSearch('');
    }
  }, [job]);

  const custQ = useQuery({
    queryKey: ['customers', 'sack-reassign', search],
    queryFn: () => customerService.getAll({ page: 1, pageSize: 50, sortBy: 'name', sortOrder: 'asc', search: search || undefined }),
    enabled: pickerOpen,
  });
  const options: PickerOption[] = (custQ.data?.data ?? []).map((c) => ({ value: c.id, label: c.name, sublabel: c.code }));

  const mut = useMutation({
    mutationFn: () => packingService.reassignSackCustomer(job!.sackId, buildReassignBody({ customerId: job!.customerId, branchId: job!.branchId }, picked.id)),
    onSuccess: (res) => {
      Toast.show({ ...reassignToast(res), visibilityTime: 8000 });
      onDismiss();
      onDone();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Cari değiştirilemedi', text2: e.message });
    },
  });
  const unchanged = !!job && picked.id === job.customerId;

  return (
    <ModuleSheet
      visible={job !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={`${job?.sackNo ?? ''} · ${REASSIGN_TITLE}`}
      subtitle={REASSIGN_DESCRIPTION}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={mut.isPending} disabled={mut.isPending || unchanged} onPress={() => mut.mutate()} testID="reassign-confirm">
            Kaydet
          </Button>
        </>
      }
      overlays={
        <PickerModal
          visible={pickerOpen}
          title="Müşteri Seç"
          options={options}
          pinnedOptions={[{ value: CUSTOMERLESS_VALUE, label: CUSTOMERLESS_LABEL, sublabel: 'Sevkiyat kurarken atanır' }]}
          selectedValue={picked.id ?? CUSTOMERLESS_VALUE}
          loading={custQ.isLoading}
          paginated
          searchValue={search}
          onSearchSubmit={setSearch}
          onSelect={(value) => {
            if (value === CUSTOMERLESS_VALUE) setPicked({ id: null, name: null });
            else setPicked({ id: value, name: options.find((o) => o.value === value)?.label ?? null });
            setPickerOpen(false);
          }}
          onDismiss={() => setPickerOpen(false)}
        />
      }
    >
      <SheetField
        label="Müşteri (opsiyonel)"
        value={picked.id ? (picked.name ?? '') : CUSTOMERLESS_LABEL}
        placeholder="Müşteri seç…"
        onPress={() => setPickerOpen(true)}
        hint={unchanged ? 'Şu anki cari — değiştirmek için dokun' : undefined}
      />
    </ModuleSheet>
  );
}
