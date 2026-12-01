import React, { useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';
import { BarcodeScannerModal } from '../../../components/BarcodeScannerModal';
import HardwareTriggerHint from '../../../components/HardwareTriggerHint';
import { useHardwareScanMode } from '../../../hooks/useScanMethod';
import { useScanClassifier } from '../../../hooks/useScanSeries';
import { packingService } from '../../../services/packing.service';
import { signalScan } from '../../../services/scanFeedback';
import type { MainStackParamList } from '../../../navigation/types';
import { resolveEntryScan } from './sevkGiris';
import { ENTRY_TRIGGER_HINT } from './scanBarUi';

/**
 * Sevkiyat girişinin "Okut" eylemi: çuval ya da top okut → ilgili carinin
 * Paketleme ekranına atla (çuvalın partisi ön seçili). Karar `resolveEntryScan`te
 * (saf, test ikizi `sevkGiris.test.ts`); burada yalnız tarayıcı + gezinme.
 *
 * Donanım okuyucu (el terminali): pencere KAPALIYKEN de tetik okuması alınır
 * (`listenWhileHidden`, DepoScreen emsali) — meşgulken dinlemez; ekran odakta
 * değilken ya da üstte başka pencere açıkken okuma almaz (`useHardwareScanTarget`).
 * `hardware` true iken ekran "Okut" tuşunu göstermez, `triggerHint`i çizer.
 */
export function useSevkScanJump(): {
  openScan: () => void;
  scanModal: React.ReactElement;
  hardware: boolean;
  triggerHint: React.ReactElement | null;
} {
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const { classify } = useScanClassifier();
  const hardware = useHardwareScanMode();
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const [busyUi, setBusyUi] = useState(false);

  const onScan = async (code: string) => {
    setOpen(false);
    if (busy.current) {
      signalScan('reject');
      return;
    }
    busy.current = true;
    setBusyUi(true);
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
      if (r.kind === 'customerless') {
        Toast.show({ type: 'success', text1: 'Müşterisiz çuval', text2: `${r.sackNo} bulundu` });
        nav.navigate('MusterisizCuval', { sackId: r.sackId, sackNo: r.sackNo });
        return;
      }
      Toast.show({ type: 'success', text1: r.customerName, text2: `${r.sackNo} bulundu` });
      nav.navigate('Paketleme', r.params);
    } catch (e) {
      signalScan('reject');
      Toast.show({ type: 'error', text1: 'Okutma çözülemedi', text2: (e as Error).message });
    } finally {
      busy.current = false;
      setBusyUi(false);
    }
  };

  const scanModal = (
    <BarcodeScannerModal
      visible={open}
      listenWhileHidden={!busyUi}
      onDismiss={() => setOpen(false)}
      onScan={onScan}
      title="Çuval ya da top okut"
      notice="Okutulan çuvalın carisi (müşterisizse çuval ekranı) açılır."
    />
  );
  const triggerHint = hardware ? <HardwareTriggerHint compact busy={busyUi} label={ENTRY_TRIGGER_HINT} /> : null;
  return { openScan: () => setOpen(true), scanModal, hardware, triggerHint };
}
