import React, { useState } from 'react';
import { IconButton } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../../../navigation/types';
import { colors } from '../../../theme';
import SackActionsSheet, { type SackAction } from './SackActionsSheet';
import { useCreateLot } from './useCreateLot';
import { lotRowParams } from './sevkGiris';

// =============================================================================
// Partisiz havuz görünümünün başlık ⋮ menüsü (yalnız sevk partisi modunda). Açık parti
// yokken parti adımı atlanır (`useLotStepSkip`); oradaki "Yeni Parti" ve "Sevkiyatlar"
// buradan erişilir — alt çubuk kalabalıklaşmaz. Yeni parti açılınca o partinin görünümü
// üste itilir (geri → havuz).
// =============================================================================

export function usePoolMenu(p: { customerId: string; customerName: string | null; enabled: boolean }) {
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const [open, setOpen] = useState(false);
  const createLot = useCreateLot(p.customerId, (lot) => nav.push('Paketleme', lotRowParams(p.customerId, lot.id)));
  const actions: SackAction[] = [
    {
      key: 'yeni-parti',
      icon: 'folder-plus-outline',
      label: 'Yeni Parti',
      hint: 'Bu cari için boş sevk partisi aç',
      disabled: createLot.creating,
      onPress: createLot.askCreate,
    },
    {
      key: 'sevkiyatlar',
      icon: 'history',
      label: 'Sevkiyatlar',
      hint: 'Bu carinin geçmiş sevkiyatları',
      onPress: () => nav.navigate('SevkiyatGecmisi', { customerId: p.customerId, customerName: p.customerName ?? '' }),
    },
  ];
  if (!p.enabled) return { menuButton: null, overlays: null };
  const menuButton = (
    <IconButton icon="dots-vertical" iconColor={colors.textOnDark} onPress={() => setOpen(true)} accessibilityLabel="Havuz menüsü" testID="pool-menu-button" />
  );
  const overlays = (
    <>
      <SackActionsSheet target={open ? { id: 'pool', label: 'Partisiz çuvallar (havuz)' } : null} actions={actions} onDismiss={() => setOpen(false)} />
      {createLot.dialog}
    </>
  );
  return { menuButton, overlays };
}
