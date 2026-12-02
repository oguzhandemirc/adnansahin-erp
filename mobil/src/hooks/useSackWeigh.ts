import { useRef, useState } from 'react';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import { useMutation } from '@tanstack/react-query';
import { packingService } from '../services/packing.service';
import { isWorkSessionLost } from '../services/api';
import type { DevicePeripheral } from '../services/peripheral.service';
import { useMachinePeripherals, primaryScaleFor } from './useMachinePeripherals';
import { buildIoFromPeripheral } from './usePeripheralIO';
import { isBonded, pairByMac } from '../services/hal/btClassic.transport';
import { SCALE_CONNECT_TIMEOUT_MS, raceConnect, weighFailureRoute, type ScaleFailureKind } from './sackWeighFallback';

// =============================================================================
// Çuval tartısı — TEK DOKUNUŞ. "Tart" (⚖) tuşuna basılınca kantardan okunur ve
// SONUÇ DOĞRUDAN kaydedilir; modal/input AÇILMAZ. Yanlışsa operatör tekrar basar
// (weighSack üzerine yazar, idempotent).
//
// Eşzamanlılık: kantar tek BT soketi (btClassic `withMacLock` zaten MAC başına
// serileştirir). İkinci dokunuş KUYRUĞA GİRMEZ, sessizce yok sayılır — operatör
// iki çuvalı aynı anda kantarda tutamaz; kuyruk yalnızca "hangi ağırlık hangi
// çuvala gitti" karışıklığı üretirdi.
//
// Fail-closed: kantar tanımsız / eşleşemedi / bağlanamadı / okunamadı / değer <= 0 →
// weighSack HİÇ ÇAĞRILMAZ (sessiz sahte değer yok). Kantara ULAŞILAMADIYSA ve ekran
// elle kg yolunu veriyorsa (`onScaleUnavailable`) bildirim yerine elle giriş açılır
// (2026-12-02, `sackWeighFallback.ts`); bağlı kantarın geçersiz okuması hep bildirimdir.
// Bağlanma (eşleştirme + bağlantı) `SCALE_CONNECT_TIMEOUT_MS` ile sınırlı; beklerken aynı
// çuvalın ⚖ tuşuna yeniden basmak beklemeyi bırakır (`weighDisabled` o tuşu açık tutar).
// =============================================================================

interface SackWeighTarget {
  id: string;
  /** Toast'ta gösterilecek insan-okur ad (çuval no / "Çuval 3"). */
  label: string;
}

/**
 * Tartının kaynağı — backend'e BEYAN edilir (`weighSack.source`). Backend
 * `shipping.simulatedWeightEnabled` kapalıyken (default) SIMULATED'ı 400 ile
 * reddeder; MANUAL muaftır (kantarsız/arızalı kaçış yolu). Çuval kg'si sevk
 * irsaliyesine ve çeki listesine basıldığı için uydurma değer kabul edilmez.
 */
export type WeighSource = 'SCALE' | 'MANUAL' | 'SIMULATED';

type ToastText = { text1: string; text2: string };
type ScaleRead = { ok: true; kg: number; source: WeighSource } | { ok: false; kind: ScaleFailureKind; toast: ToastText };

const unavailable = (text1: string, text2: string): ScaleRead => ({ ok: false, kind: 'unavailable', toast: { text1, text2 } });
const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** BT kantarı eşleşmemişse eşleştir (PIN diyaloğu). Hata = kantara ulaşılamadı. */
async function ensurePaired(address: string): Promise<ScaleRead | null> {
  try {
    if (!(await isBonded(address))) {
      Toast.show({
        type: 'info',
        text1: 'Kantar ilk kez eşleştiriliyor',
        text2: 'PIN sorulursa girin (ör. 1234) — sonraki tartılarda otomatik bağlanır.',
        visibilityTime: 8000,
      });
      await pairByMac(address);
    }
    return null;
  } catch (e) {
    return unavailable('Kantar eşleştirilemedi', errText(e, 'Kantar açık ve menzilde mi? PIN girildi mi?'));
  }
}

type ScaleIo = ReturnType<typeof buildIoFromPeripheral>;

/** Eşleştir + bağlantıyı dene. `null` = bağlı; hata = ulaşılamadı (asla reddetmez). */
async function connectScale(p: DevicePeripheral, io: ScaleIo): Promise<ScaleRead | null> {
  if (p.connectionType === 'BLUETOOTH_SPP' && p.address) {
    const pairFail = await ensurePaired(p.address);
    if (pairFail) return pairFail;
  }
  try {
    await io.transport!.test();
    return null;
  } catch (e) {
    return unavailable('Kantara bağlanılamadı', errText(e, 'Kantar açık ve menzilde mi?'));
  }
}

/** Bağlanma aşamasının denetimi: süre sınırı + operatörün "bekleme, elle gir" bırakması. */
interface ConnectGuard {
  abort: Promise<void>;
  onPhase: (connecting: boolean) => void;
}

/**
 * Kantardan brüt kg oku (toast yalnız bilgi amaçlı: eşleştirme / simülasyon; hata DÖNER).
 * Bağlantı (`transport.test`) okumadan ÖNCE ayrı denenir ki "ulaşılamadı" ile "bağlı ama
 * okunamadı" ayrışsın; bağlanma `SCALE_CONNECT_TIMEOUT_MS` ile sınırlıdır (süre dolunca ya da
 * operatör bırakınca "ulaşılamadı"; geç gelen native sonuç yok sayılır). Simüle cihazın değeri
 * SIMULATED beyan edilir (bayrak kapalıysa 400).
 */
async function readScale(p: DevicePeripheral | null, guard: ConnectGuard): Promise<ScaleRead> {
  if (!p) return unavailable('Kantar tanımlı değil', 'Admin → Cihaz Kaydı’ndan bu yere SCALE ekleyin (veya ⋮ → “Elle kg gir”).');
  if (p.simulate) {
    const v = Math.round((10 + Math.random() * 90) * 10) / 10;
    Toast.show({ type: 'info', text1: 'SİMÜLASYON tartısı', text2: `${v} kg gerçek ölçüm DEĞİL — cihaz kaydında “simulate” açık.`, visibilityTime: 6000 });
    return { ok: true, kg: v, source: 'SIMULATED' };
  }
  const io = buildIoFromPeripheral(p);
  if (!io.supported || !io.transport || !io.codec) {
    return unavailable('Kantar okunamıyor', 'Bu derlemede/bağlantı türünde desteklenmiyor (native build / connectionType).');
  }
  guard.onPhase(true);
  const conn = await raceConnect(connectScale(p, io), SCALE_CONNECT_TIMEOUT_MS, guard.abort);
  guard.onPhase(false);
  if (!conn.done) {
    Toast.hide(); // "ilk kez eşleştiriliyor" bilgisi elle pencerenin üstünde kalmasın
    return unavailable('Kantara ulaşılamadı', 'Kantar açık ve menzilde mi? Bluetooth açık mı?');
  }
  if (conn.value) return conn.value;
  try {
    const raw = await io.transport.read({
      readMode: p.readMode,
      pollCommand: p.pollCommand ?? undefined,
      terminator: p.terminator ?? undefined,
      timeoutMs: p.timeoutMs ?? undefined,
      framePattern: p.identifyPattern ?? undefined,
    });
    const v = io.codec.decode(raw);
    if (v != null && v > 0) return { ok: true, kg: v, source: 'SCALE' };
    throw new Error('Geçerli tartı gelmedi');
  } catch (e) {
    return { ok: false, kind: 'invalid', toast: { text1: 'Kantar okunamadı', text2: errText(e, 'Kantar kapalı/menzil dışı veya komut yanlış olabilir') } };
  }
}

export interface WeighOptions {
  /**
   * Kantara ulaşılamadığında (bağlı değil) bildirim yerine çağrılır — ekran elle kg
   * penceresini açar. YALNIZ elle kg yetkisi olana verilir; verilmezse bugünkü bildirim.
   */
  onScaleUnavailable?: () => void;
}

/** Bağlanma aşamasındaki çuval + "beklemeyi bırak" tetiği (ikon basılabilir kalır). */
function useConnectAbort() {
  const [connectingSackId, setConnectingSackId] = useState<string | null>(null);
  const abortRef = useRef<{ sackId: string; abort: () => void } | null>(null);
  const guardFor = (sackId: string): ConnectGuard => {
    let abort: () => void = () => undefined;
    const p = new Promise<void>((resolve) => (abort = resolve));
    return {
      abort: p,
      onPhase: (connecting) => {
        abortRef.current = connecting ? { sackId, abort } : null;
        setConnectingSackId(connecting ? sackId : null);
      },
    };
  };
  return {
    connectingSackId,
    guardFor,
    /** Yalnız bağlanması beklenen çuval için bırakır; başka çuval/okuma aşaması → no-op. */
    abortFor: (sackId: string) => {
      if (abortRef.current?.sackId === sackId) abortRef.current.abort();
    },
    reset: () => {
      abortRef.current = null;
      setConnectingSackId(null);
    },
  };
}

export function useSackWeigh(onSaved: () => void) {
  // Bu telefonun atandığı oturumun (makine/istasyon) SCALE cihaz(lar)ı.
  const scalePeripherals = useMachinePeripherals('SCALE');
  // Hangi çuvalın ikonunda spinner dönecek (null = boşta).
  const [weighingSackId, setWeighingSackId] = useState<string | null>(null);
  // Render'dan bağımsız meşgul bayrağı — hızlı çift dokunuşu state gecikmeden önce yakalar.
  const busyRef = useRef(false);

  const saveMut = useMutation({
    // `source`: tartının KAYNAĞI — backend simüle kantar korumasının girdisi
    // (`shipping.simulatedWeightEnabled` kapalıyken SIMULATED 400 döner). MANUAL
    // muaftır. Mobilde backend ayrıca oturumun kantarını kendi çözüp çapraz kontrol
    // eder → SCALE beyanı tek başına yeterli/güvenilir sinyal değildir, olması da
    // gerekmiyor.
    mutationFn: ({ sackId, kg, source }: { sackId: string; kg: number; source: WeighSource }) =>
      packingService.weighSack(sackId, { weightKg: kg, source }),
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      // 409 = çuval bu sırada bir sevkiyata atandı (touchWarehouseSackTx guard'ı).
      // 400 = simüle kantar reddi → backend'in Türkçe mesajı doğrudan gösterilir
      // ("…simülasyon bayrağını kapatın, ya da ⋮ → Elle kg gir").
      Toast.show({ type: 'error', text1: 'Tartı kaydedilemedi', text2: e.message, visibilityTime: 6000 });
    },
  });

  const { connectingSackId, guardFor, abortFor, reset: resetConnect } = useConnectAbort();

  /** Oku → kaydet. `true` = kantara ulaşılamadı ve elle giriş açılmalı (bildirim verilmedi). */
  const readAndSave = async (sack: SackWeighTarget, manualAvailable: boolean): Promise<boolean> => {
    try {
      const read = await readScale(primaryScaleFor(scalePeripherals), guardFor(sack.id));
      if (!read.ok) {
        // DB'ye HİÇ gitmedik. Ulaşılamayan kantar + elle yol → pencere (bildirim yok).
        if (weighFailureRoute(read.kind, manualAvailable) === 'manual') return true;
        Toast.show({ type: 'error', ...read.toast, visibilityTime: 6000 });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return false;
      }
      await saveMut.mutateAsync({ sackId: sack.id, kg: read.kg, source: read.source });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({ type: 'success', text1: `${read.kg.toLocaleString('tr-TR')} kg`, text2: sack.label });
      onSaved();
    } catch {
      // saveMut.onError toast'ladı; burada yutuyoruz (mutateAsync reject eder).
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    return false;
  };

  /** ⚖ tek dokunuş: oku → doğrudan kaydet → listeyi tazele. */
  const weigh = async (sack: SackWeighTarget, opts?: WeighOptions): Promise<void> => {
    // Bağlanma beklenirken aynı çuvala yeniden basış = beklemeyi bırak; gerisi sessizce yok sayılır.
    if (busyRef.current) return abortFor(sack.id);
    busyRef.current = true;
    setWeighingSackId(sack.id);
    let openManual = false;
    try {
      openManual = await readAndSave(sack, !!opts?.onScaleUnavailable);
    } finally {
      busyRef.current = false;
      resetConnect();
      setWeighingSackId(null);
    }
    // Meşgul bayrağı düştükten SONRA: elle kaydet (`saveManual`) "okuma sürüyor" demesin.
    if (openManual) opts?.onScaleUnavailable?.();
  };

  /**
   * ⋮ → "Elle kg gir" yolu — kantarsız/arızalı durum için. `source: MANUAL` beyan
   * edilir ve simüle korumasından MUAFTIR (operatör değeri kendi yazmıştır).
   */
  const saveManual = async (sack: SackWeighTarget, kg: number): Promise<boolean> => {
    // D10: `busyRef` kontrolü — kantar okuması SÜRERKEN ⋮ → elle giriş aynı çuvala
    // İKİNCİ bir weighSack atıyordu; son yazan kazanıyor ve hangi değerin (kantar mı
    // elle mi) kaldığı belirsizleşiyordu. ⚖ tuşları `busy` ile pasifleşiyor ama ⋮
    // yolu ona bağlı değildi.
    if (busyRef.current) {
      Toast.show({
        type: 'info',
        text1: 'Kantar okuması sürüyor',
        text2: 'Bitmesini bekleyip tekrar deneyin.',
      });
      return false;
    }
    busyRef.current = true;
    try {
      await saveMut.mutateAsync({ sackId: sack.id, kg, source: 'MANUAL' });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({ type: 'success', text1: `${kg.toLocaleString('tr-TR')} kg (elle)`, text2: sack.label });
      onSaved();
      return true;
    } catch {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return false;
    } finally {
      busyRef.current = false;
    }
  };

  return {
    /** Hangi çuval tartılıyor (ikon spinner'ı) — null = boşta. */
    weighingSackId,
    /** Kantara bağlanılmaya çalışılan çuval — onun ⚖ tuşu AÇIK kalır (yeniden basış = elle giriş). */
    connectingSackId,
    /** Kantar/kayıt işi sürüyor mu (tüm ⚖ tuşlarını pasifleştirmek için). */
    busy: weighingSackId !== null || saveMut.isPending,
    /** Bu çuvalın ⚖ tuşu pasif mi (meşgul, ama bağlanma beklenen çuvalınki değil). */
    weighDisabled: (sackId: string) => (weighingSackId !== null || saveMut.isPending) && connectingSackId !== sackId,
    weigh,
    saveManual,
    /** Kantar tanımlı mı — UI ipucu için (yoksa ⋮ → elle gir tek yol). */
    hasScale: primaryScaleFor(scalePeripherals) != null,
  };
}
