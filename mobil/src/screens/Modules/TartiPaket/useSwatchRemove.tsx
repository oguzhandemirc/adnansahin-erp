import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import ConfirmDialog from '../../../components/ConfirmDialog';
import { isWorkSessionLost } from '../../../services/api';
import { packingService, type PoolSackSwatch } from '../../../services/packing.service';

// =============================================================================
// Kartelayı çuvaldan çıkar (masaüstü `SackEditorView` kartela satırındaki X ikizi),
// tablette ONAYLI: el terminalinde yanlış dokunuş kolay. Uç `POST
// /shipping/swatches/:id/remove-from-sack` — kartela serbest kalır (silinmez).
// =============================================================================

export interface SwatchRemoveTarget {
  swatch: PoolSackSwatch;
  sackLabel: string;
}

export function swatchLabel(sw: Pick<PoolSackSwatch, 'barcode' | 'item' | 'color'>): string {
  const name = sw.color ? `${sw.item?.name ?? '—'} · ${sw.color.name}` : (sw.item?.name ?? '—');
  return sw.barcode ? `${name} (${sw.barcode})` : name;
}

export function useSwatchRemove(onDone: () => void) {
  const [target, setTarget] = useState<SwatchRemoveTarget | null>(null);
  const mut = useMutation({
    mutationFn: (swatchId: string) => packingService.removeSwatchFromSack(swatchId),
    onSuccess: () => {
      setTarget(null);
      Toast.show({ type: 'success', text1: 'Kartela çuvaldan çıkarıldı' });
      onDone();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Çıkarılamadı', text2: e.message });
    },
  });

  const dialog = (
    <ConfirmDialog
      kind="simple"
      visible={target !== null}
      onDismiss={() => !mut.isPending && setTarget(null)}
      title="Kartelayı çuvaldan çıkar"
      description={target ? `${swatchLabel(target.swatch)} — ${target.sackLabel} çuvalından çıkarılsın mı? Kartela silinmez, serbest kalır.` : ''}
      confirmLabel="Çıkar"
      cancelLabel="Vazgeç"
      confirming={mut.isPending}
      onConfirm={() => target && mut.mutate(target.swatch.id)}
    />
  );
  return { ask: setTarget, dialog };
}
