import React, { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomAction } from '../../../components/BottomActionBar';
import { packingService, type SackSearchRow } from '../../../services/packing.service';
import { usePackingLotMode } from '../../../hooks/useFeatureFlags';
import type { MainStackParamList } from '../../../navigation/types';
import { useAssignLot } from './AssignLotSheet';
import { useBulkSackOps } from './useBulkSackOps';
import { invalidateSackDetail } from './useSackOps';
import { useLotSelection } from './useLotSelection';
import { assignBlock, assignButtonLabel } from './lotManage';
import { lotStripLines } from './lotShip';
import { lotTotals } from './sevkKur';
import { bulkOpsButtonLabel } from './sackOps';
import { isSelectableRow, toKurSacks } from './sackSearch';

// =============================================================================
// "Tüm Çuvallar" SEÇİM + TOPLU İŞLEMLER — masaüstü `SacksListView` (`enableSelection`: yalnız
// depodaki çuval) + `SackBulkActions`: Sevk Et (n) · Partiye Al (n) · İşlemler (n) = Dağıt · Sil ·
// İz. Parça parça parti içi görünümle ORTAK: seçim `useLotSelection`, sevk kümesi `lotShipPlan`
// (yalnız dolu), Partiye Al `useAssignLot` (+ masaüstü tek-cari engeli `assignBlock`), toplu
// işlemler `useBulkSackOps`. Sevk Et satırların anlık görüntüsüyle Sevkiyat Kur'u açar (çok carili
// seçim orada masaüstü metniyle reddedilir, müşterisiz seçimde müşteri seçilir).
// Çeki Listesi / İçerik Dökümü belge işidir (sonraki dilim).
// =============================================================================

export function useSackSearchBulk(p: { rows: readonly SackSearchRow[]; selKey: string; onChanged: () => void }) {
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const qc = useQueryClient();
  const lotMode = usePackingLotMode();
  const selectable = useMemo(() => p.rows.filter(isSelectableRow), [p.rows]);
  const sel = useLotSelection(selectable, p.selKey);
  const picked = useMemo(() => selectable.filter((s) => sel.selected.has(s.id)), [selectable, sel.selected]);
  const selecting = picked.length > 0;
  const assign = assignBlock(picked);
  const groupsQ = useQuery({
    queryKey: ['packing-groups', assign.customerId],
    queryFn: () => packingService.listPackingGroups(assign.customerId ?? ''),
    enabled: lotMode && selecting && !!assign.customerId,
    staleTime: 5_000,
  });
  const done = () => {
    sel.clear();
    p.onChanged();
  };
  const assignLot = useAssignLot({ customerId: assign.customerId, currentLotId: null, lots: groupsQ.data?.data ?? [], onDone: done, block: assign.block });
  const bulk = useBulkSackOps({
    onChanged: () => {
      invalidateSackDetail(qc);
      p.onChanged();
    },
    onBulkDone: sel.clear,
  });
  const plan = sel.plan;
  const n = picked.length;

  const actions: BottomAction[] = [
    { key: 'partiye-al', icon: 'folder-move-outline', label: assignButtonLabel(n), labelLines: 2, accessibilityLabel: `Seçili ${n} çuvalı partiye al`, onPress: () => assignLot.open(picked.map((s) => s.id)) },
    { key: 'islemler', icon: 'dots-horizontal-circle-outline', label: bulkOpsButtonLabel(n), labelLines: 2, accessibilityLabel: `Seçili ${n} çuval için işlemler: dağıt, sil, iz`, onPress: () => bulk.openBulk(picked) },
    {
      key: 'sevk',
      icon: 'truck-fast',
      label: plan.label,
      labelLines: 2,
      disabled: plan.disabled,
      accessibilityLabel: `${plan.label}: yalnız seçili dolu çuvallar`,
      onPress: () => {
        const ids = new Set(plan.sackIds);
        nav.navigate('SevkKur', { customerId: null, branchId: null, packingGroupId: null, sackIds: plan.sackIds, sacks: toKurSacks(picked.filter((s) => ids.has(s.id))) });
      },
    },
  ];

  return {
    lotMode,
    selecting,
    selected: sel.selected,
    toggle: sel.toggle,
    clear: sel.clear,
    selectAll: sel.selectAll,
    allSelected: selecting && n === selectable.length,
    /** Seçim varken şerit metni: "3 seçili · 612,4 m · 172 kg" (parti içi şeritle aynı biçim). */
    stripText: selecting ? lotStripLines(lotTotals(picked), lotTotals(picked)).primary : null,
    /** Alt menünün üstündeki uyarı ("2 boş çuval sevke girmez."). */
    hint: selecting ? plan.hint : null,
    actions,
    overlays: (
      <>
        {assignLot.sheet}
        {bulk.overlays}
      </>
    ),
  };
}
