// Play uygulama içi güncellemenin durum kancası — sorar, olayları dinler, kararı verir.
// Karar saf yüklemlerdedir (`services/playUpdate.ts`, `services/playUpdateBanner.ts`); görünüm
// `components/update/*` (tek sağlayıcı: `UpdateProvider`). Kullanıcı kararı 2026-12-02: uyarı her
// ekranda; indirme boşta kendiliğinden başlar; kurulum yalnız boşta + kuyruk boşken, 10 sn görünür
// geri sayımla kendiliğinden — dokunma sayımı iptal eder.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

import { rootNavigationRef } from '../navigation/navigationRef';
import { bekleyenYazimSayisi } from '../offline/pendingStationWrites';
import {
  isIdle,
  isRestartSafe,
  playCheckDue,
  type PlayCheckTrigger,
  offeredFlow,
  startPlayUpdate,
  decidePlayUpdate,
  onPlayEvent,
  queryPlay,
  completePlayUpdate,
  installedFromPlay,
  type PlayDecision,
  type PlayQuery,
} from '../services/playUpdate';
import {
  autoDownloadKey,
  autoRestartPlan,
  downloadPercent,
  playBanner,
  shouldAutoDownload,
  type AutoRestartPlan,
  type UpdateBanner,
} from '../services/playUpdateBanner';
import { getLastActivity, withSystemDialog } from '../store/lockStore';
import { useAuthStore } from '../store/authStore';

/** Kalp atışı: boşta kararını tazeler; Play sorgusu yine yalnız 15 dk dolunca. */
const PLAY_HEARTBEAT_MS = 10_000;
/** İndirildikten sonra geri sayım saniye saniye akar. */
const COUNTDOWN_TICK_MS = 1_000;

export interface PlayUpdateState {
  decision: PlayDecision;
  /** Her ekranda görünen uyarı (şerit + ana menü kartı). */
  banner: UpdateBanner;
  /** "Güncelle": zorunluysa tam ekran, değilse izinli akış. */
  update: (mandatory: boolean) => void;
  restart: () => void;
}

/** Oturum açılışı ayrı tetiktir ve aralığı sıfırlar: vardiya değişiminde giren kişi taze denetim alır. */
function useCheckOnLogin(check: (trigger: PlayCheckTrigger) => Promise<void>) {
  const token = useAuthStore((st) => st.token);
  const prevToken = useRef<string | null>(null);
  useEffect(() => {
    const loggedIn = !prevToken.current && !!token;
    prevToken.current = token;
    if (loggedIn) void check('giris');
  }, [token, check]);
}

/** Öndeyken `ms` aralıkla `onTick`; arka planda durur. */
function useForegroundInterval(active: boolean, ms: number, onTick: () => void) {
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer) timer = setInterval(onTick, ms);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (d) => (d === 'active' ? start() : stop()));
    return () => {
      sub.remove();
      stop();
    };
  }, [active, ms, onTick]);
}

/** Play'e sorar (açılış, ön plan, giriş, olay, 15 dk) ve olayları duruma işler. */
function usePlayQuery(enabled: boolean) {
  const [query, setQuery] = useState<PlayQuery | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const lastCheck = useRef(0);

  const check = useCallback(
    async (trigger: PlayCheckTrigger) => {
      if (!enabled) return;
      if (!playCheckDue(trigger, lastCheck.current, Date.now())) return;
      lastCheck.current = Date.now();
      const net = await NetInfo.fetch().catch(() => null);
      const connected = net?.isConnected ?? null;
      setOnline(connected);
      if (connected === false) return;
      setQuery(await queryPlay());
    },
    [enabled],
  );

  const heartbeat = useCallback(() => {
    setNow(Date.now());
    void check('zamanlayici');
  }, [check]);
  useForegroundInterval(enabled, PLAY_HEARTBEAT_MS, heartbeat);
  const tick = useCallback(() => setNow(Date.now()), []);
  useForegroundInterval(enabled && query?.kind === 'indirildi', COUNTDOWN_TICK_MS, tick);

  useEffect(() => {
    if (!enabled) return;
    void check('acilis');
    const sub = AppState.addEventListener('change', (d) => {
      if (d === 'active') void check('on-plan');
    });
    return () => sub.remove();
  }, [enabled, check]);
  useCheckOnLogin(check);

  // Play olayları: indirme ilerledi/bitti, akış iptal edildi/başarısız → taze sorgu.
  useEffect(() => {
    if (!enabled) return;
    return onPlayEvent((e) => {
      if (e.state === 'indiriliyor') {
        const next: PlayQuery = { kind: 'indiriliyor', downloaded: e.downloaded, total: e.total };
        // Yüzde değişmedikçe yeniden çizme yok (Play sık ilerleme olayı yollar).
        setQuery((o) =>
          o?.kind === 'indiriliyor' && downloadPercent(o.downloaded, o.total) === downloadPercent(e.downloaded, e.total)
            ? o
            : next,
        );
      } else if (e.state === 'indirildi') setQuery({ kind: 'indirildi' });
      else if (e.state === 'iptal' || e.state === 'basarisiz') void check('olay');
    });
  }, [enabled, check]);

  return { query, online, now };
}

/** Odaktaki ekran (iç içe yığının en derini). */
function useCurrentScreen(enabled: boolean): string | undefined {
  const [screen, setScreen] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    const read = () => setScreen(rootNavigationRef.isReady() ? rootNavigationRef.getCurrentRoute()?.name : undefined);
    read();
    return rootNavigationRef.addListener('state', read);
  }, [enabled]);
  return screen;
}

/** İndirildi + boşta EKRANI + kuyruk boş + önde → geri sayım; süre dolunca BİR kez kurar. */
function useAutoRestart(downloaded: boolean, restartSafe: boolean, now: number): AutoRestartPlan {
  const eligible = downloaded && restartSafe && AppState.currentState === 'active';
  const [eligibleSince, setEligibleSince] = useState<number | null>(null);
  const fired = useRef(false);
  useEffect(() => {
    setEligibleSince(eligible ? Date.now() : null);
  }, [eligible]);
  useEffect(() => {
    if (!downloaded) fired.current = false;
  }, [downloaded]);
  const plan = autoRestartPlan({ eligible, eligibleSince, lastActivity: getLastActivity(), now });
  useEffect(() => {
    if (plan.kind !== 'kur' || fired.current) return;
    fired.current = true;
    completePlayUpdate();
  }, [plan.kind]);
  return plan;
}

/** Esnek indirme boşta kendiliğinden başlar (Play onay penceresi işi kesmesin); sürüm başına bir kez. */
function useAutoDownload(query: PlayQuery | null, idle: boolean) {
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!query || !shouldAutoDownload(query, idle, asked.current)) return;
    asked.current = autoDownloadKey(query);
    void withSystemDialog(() => startPlayUpdate('esnek'));
  }, [query, idle]);
}

/** Zorunlu/yarım kalmış tam ekran akış boşta bir kez kendiliğinden açılır; kapatılırsa kilit örtüsü kalır. */
function useAutoImmediate(decision: PlayDecision, query: PlayQuery | null) {
  const started = useRef(false);
  useEffect(() => {
    started.current = false;
  }, [query]);
  useEffect(() => {
    if (decision !== 'hemen' || started.current) return;
    started.current = true;
    void withSystemDialog(() => startPlayUpdate('hemen'));
  }, [decision]);
}

export function usePlayUpdate(mandatory: boolean): PlayUpdateState {
  const enabled = useRef(installedFromPlay()).current;
  const { query, online, now } = usePlayQuery(enabled);
  const screen = useCurrentScreen(enabled);
  const idle = isIdle(screen, bekleyenYazimSayisi(), now - getLastActivity());
  const decision = decidePlayUpdate({ moduleAvailable: enabled, installedFromPlay: enabled, online, query, mandatory, idle });

  useAutoImmediate(decision, query);
  useAutoDownload(decision === 'oner' ? query : null, idle);
  // Kurulum `idle`den DAR: iş ekranında süre dolsa da yarım form olabilir (bkz. isRestartSafe).
  const restartSafe = isRestartSafe(screen, bekleyenYazimSayisi());
  const plan = useAutoRestart(decision === 'yeniden-baslat', restartSafe, now);

  const update = useCallback(
    (mandatoryFlow: boolean) => {
      const kind = mandatoryFlow || query?.kind === 'suruyor' ? 'hemen' : offeredFlow(query);
      if (!kind) return;
      void withSystemDialog(() => startPlayUpdate(kind));
    },
    [query],
  );
  const restart = useCallback(() => {
    completePlayUpdate();
  }, []);

  return { decision, banner: playBanner({ decision, query, idle: restartSafe, plan }), update, restart };
}
