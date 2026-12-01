import React, { useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import { BarcodeScannerModal } from '../../../components/BarcodeScannerModal';
import { useScanClassifier } from '../../../hooks/useScanSeries';
import { packingService } from '../../../services/packing.service';
import { signalScan } from '../../../services/scanFeedback';
import type { MainStackParamList } from '../../../navigation/types';
import { resolveEntryScan } from './sevkGiris';

/**
 * Sevkiyat girişinin "Okut" eylemi: çuval ya da top okut → ilgili carinin
 * Paketleme ekranına atla (çuvalın partisi ön seçili). Karar `resolveEntryScan`te
 * (saf, test ikizi `sevkGiris.test.ts`); burada yalnız tarayıcı + gezinme.
 */
export function useSevkScanJump(): { openScan: () => void; scanModal: React.ReactElement } {
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { classify } = useScanClassifier();
  const [open, setOpen] = useState(false);
  const busy = useRef(false);

  const onScan = async (code: string) => {
    setOpen(false);
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await resolveEntryScan(code, {
        findPoolSacks: async (c) => (await packingService.findPoolSacks(c)).data,
        locateRoll: async (c) => (await packingService.locateRoll(c)).data,
        isSackKind: (c) => classify(c).kind === 'SACK',
      });
      if (r.kind === 'error') {
        signalScan('reject');
        Toast.show({ type: 'error', text1: r.title, text2: r.message, visibilityTime: 6000 });
        return;
      }
      signalScan('accept');
      Toast.show({ type: 'success', text1: r.customerName, text2: `${r.sackNo} bulundu` });
      nav.navigate('Paketleme', r.params);
    } catch (e) {
      signalScan('reject');
      Toast.show({ type: 'error', text1: 'Okutma çözülemedi', text2: (e as Error).message });
    } finally {
      busy.current = false;
    }
  };

  const scanModal = (
    <BarcodeScannerModal
      visible={open}
      onDismiss={() => setOpen(false)}
      onScan={onScan}
      title="Çuval ya da top okut"
      notice="Okutulan çuvalın carisi açılır."
    />
  );
  return { openScan: () => setOpen(true), scanModal };
}
