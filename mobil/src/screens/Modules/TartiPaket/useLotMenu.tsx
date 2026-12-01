import React, { useState } from 'react';
import { IconButton } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import ConfirmDialog from '../../../components/ConfirmDialog';
import { packingService, type PackingGroupSummary } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { usePermissions } from '../../../hooks/usePermission';
import { colors } from '../../../theme';
import SackActionsSheet, { type SackAction } from './SackActionsSheet';
import LotEditSheet from './LotEditSheet';
import { LotDistributeSheet, LotReleaseSheet } from './LotBulkSheets';
import { LOT_MANAGE_PERMISSION, LOT_MENU_LABEL, lotMenuItems, type LotMenuKey } from './lotManage';
import { lotDocItems } from './sackDocs';
import { useSackDocs } from './SackDocSheet';

// =============================================================================
// Parti içi ekranın başlığındaki ⋮ (masaüstü `PackingLotHeaderMenu` ikizi):
// adı/notu düzenle · parti dökümü · çeki listesi · çuvalları havuza çıkar… · topları depoya
// çek… · sil (yalnız boş parti + `shipping:packing-lot`). Görünürlük `lotMenuItems` +
// `lotDocItems`te; madde yoksa ⋮ çizilmez.
// =============================================================================

/** Parti değişikliğinden sonra tazelenecek önbellekler (Paketleme + parti listesi + özet). */
export function invalidateLotViews(qc: QueryClient, customerId: string): void {
  void qc.invalidateQueries({ queryKey: ['pool-sacks', customerId] });
  void qc.invalidateQueries({ queryKey: ['packing-groups', customerId] });
  void qc.invalidateQueries({ queryKey: ['packing-lot-summary', customerId] });
}

const ICON: Record<LotMenuKey, string> = {
  edit: 'pencil-outline',
  release: 'package-variant',
  distribute: 'warehouse',
  delete: 'trash-can-outline',
};

export function useLotMenu(p: {
  customerId: string;
  lot: PackingGroupSummary | null;
  lotMode: boolean;
  /** Partinin depo çuvalları (cari havuzu cursor'suz TAM liste) — ⋮ "Çeki listesi" kapsamı. */
  sackIds: string[];
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const canManage = usePermissions().has(LOT_MANAGE_PERMISSION);
  const [menuOpen, setMenuOpen] = useState(false);
  const [action, setAction] = useState<LotMenuKey | null>(null);
  const docs = useSackDocs();
  const keys = lotMenuItems({ lotMode: p.lotMode, lot: p.lot, canManage });
  const docItems = lotDocItems({ lotMode: p.lotMode, lot: p.lot, sackIds: p.sackIds });
  const refresh = () => invalidateLotViews(qc, p.customerId);
  const close = () => setAction(null);

  const removeMut = useMutation({
    mutationFn: () => packingService.deletePackingGroup(p.lot!.id),
    onSuccess: (res) => {
      Toast.show({ type: 'success', text1: res.message ?? `${p.lot?.name ?? 'Parti'} silindi` });
      close();
      p.onDeleted();
      refresh();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Parti silinemedi', text2: e.message });
    },
  });

  const lotActions: SackAction[] = keys.map((k) => ({
    key: k,
    icon: ICON[k],
    label: LOT_MENU_LABEL[k],
    danger: k === 'delete' || k === 'distribute',
    onPress: () => setAction(k),
  }));
  // Belge maddeleri (Parti dökümü · Çeki listesi) düzenlemenin hemen altında, yıkıcılardan önce.
  const docActions: SackAction[] = docItems.map((d) => ({ key: d.key, icon: d.icon, label: d.label, hint: d.hint, onPress: () => docs.open(d.job) }));
  const actions = [...lotActions.slice(0, 1), ...docActions, ...lotActions.slice(1)];
  const lot = p.lot;

  const menuButton =
    keys.length > 0 ? (
      <IconButton icon="dots-vertical" iconColor={colors.textOnDark} onPress={() => setMenuOpen(true)} accessibilityLabel="Parti menüsü" testID="lot-menu-button" />
    ) : null;

  const overlays = (
    <>
      <SackActionsSheet target={menuOpen && lot ? { id: lot.id, label: lot.name } : null} actions={actions} onDismiss={() => setMenuOpen(false)} />
      {docs.sheet}
      <LotEditSheet lot={action === 'edit' ? lot : null} onDismiss={close} onSaved={refresh} />
      <LotReleaseSheet lot={action === 'release' ? lot : null} onDismiss={close} onDone={refresh} />
      <LotDistributeSheet lot={action === 'distribute' ? lot : null} onDismiss={close} onDone={refresh} />
      <ConfirmDialog
        kind="simple"
        visible={action === 'delete'}
        onDismiss={() => !removeMut.isPending && close()}
        title={`${lot?.name ?? ''} silinsin mi?`}
        description="Hiç çuvalı olmamış parti silinir. Geri alınamaz; gerekirse yeni parti açılır."
        confirmLabel="Sil"
        cancelLabel="Vazgeç"
        confirming={removeMut.isPending}
        onConfirm={() => removeMut.mutate()}
      />
    </>
  );

  /** Parti notu satırına dokununca doğrudan düzenleme (menü açılmadan). */
  const openEdit = keys.includes('edit') ? () => setAction('edit') : null;
  return { menuButton, overlays, openEdit };
}
