import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import ConfirmDialog from '../../../components/ConfirmDialog';
import { packingService, type PackingGroupSummary } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { useAttemptToken } from '../../../offline/attemptToken';

/**
 * "Yeni Parti" — masaüstü "Sevk Partisi Oluştur" ikizi (`PackingLotListView.useCreateLot`): çuvalsız
 * parti, ad sunucuda otomatik numaralanır (masaüstünde de alan YOK). Tablette yanlış dokunuşla boş
 * parti doğmasın diye tek onay penceresi. Token mantıksal deneme başına (başarıda yenilenir).
 */
export function useCreateLot(customerId: string, onCreated: (lot: PackingGroupSummary) => void) {
  const qc = useQueryClient();
  const attempt = useAttemptToken();
  const [ask, setAsk] = useState(false);

  const mut = useMutation({
    mutationFn: () => packingService.createEmptyPackingLot({ customerId, clientToken: attempt.token() }),
    onSuccess: (res) => {
      attempt.onSuccess();
      setAsk(false);
      void qc.invalidateQueries({ queryKey: ['packing-groups', customerId] });
      void qc.invalidateQueries({ queryKey: ['packing-lot-summary', customerId] });
      Toast.show({ type: 'success', text1: `${res.data.name} oluşturuldu`, text2: 'Çuval açmaya başlayabilirsiniz.' });
      onCreated(res.data);
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      attempt.onFailure(e);
      Toast.show({ type: 'error', text1: 'Parti oluşturulamadı', text2: e.message });
    },
  });

  const dialog = (
    <ConfirmDialog
      kind="simple"
      visible={ask}
      onDismiss={() => !mut.isPending && setAsk(false)}
      title="Yeni sevk partisi"
      description="Bu cari için boş bir sevk partisi açılır; adı otomatik verilir. Ardından partiye çuval açabilirsiniz."
      confirmLabel="Oluştur"
      cancelLabel="Vazgeç"
      confirming={mut.isPending}
      onConfirm={() => mut.mutate()}
    />
  );
  return { askCreate: () => setAsk(true), creating: mut.isPending, dialog };
}
