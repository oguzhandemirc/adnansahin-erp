// Güncelleme durumunun TEK sahibi: sunucu politikası (`/api/client-policy/mobil`) + Play kancası
// + (yalnız `__DEV__`) önizleme. Tüketiciler: `UpdateFrame` (her ekranda şerit), `UpdateHeroSlot`
// (ana menü kartı), `UpdateGate` (zorunlu sürüm kilidi), `UpdatePreviewRow` (Ayarlar).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { UpdateUiContext, type UpdateUi } from './updateUiContext';
import { useAuthStore } from '../../store/authStore';
import { kuruluVersionName } from '../../services/appVersion';
import { bekleyenYazimSayisi } from '../../offline/pendingStationWrites';
import {
  kilitlenmeliMi,
  politikaDegerlendir,
  politikaOku,
} from '../../services/clientPolicy.service';
import { usePlayUpdate } from '../../hooks/usePlayUpdate';
import {
  PREVIEW_STEPS,
  previewBanner,
  type BannerAction,
} from '../../services/playUpdateBanner';

/** Açılış, ön plana dönüş ve her girişte taze politika (vardiya değişimi eski sonucun gölgesinde kalmasın). */
type PolicyStatus = ReturnType<typeof politikaDegerlendir>;

function useClientPolicy(): PolicyStatus {
  const [status, setStatus] = useState<PolicyStatus>({ eski: false, sebep: null });
  const refresh = useCallback(async () => {
    const fetched = await politikaOku();
    setStatus(politikaDegerlendir({ politika: fetched, apkSurumu: kuruluVersionName() }));
  }, []);
  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', (d) => {
      if (d === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  const token = useAuthStore((st) => st.token);
  const prevToken = useRef<string | null>(null);
  useEffect(() => {
    const loggedIn = !prevToken.current && !!token;
    prevToken.current = token;
    if (loggedIn) void refresh();
  }, [token, refresh]);
  return status;
}

/** Geliştirme önizlemesi: gerçek Play çağrısı YOK; sayım adımında saniyede bir yeniden çizer. */
function usePreview() {
  const [step, setStep] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const counting = step !== null && PREVIEW_STEPS[step]?.kind === 'hazir';
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [counting]);
  const next = useCallback(() => {
    if (!__DEV__) return;
    setStep((s) => {
      const n = s === null ? 0 : s + 1;
      return n < PREVIEW_STEPS.length ? n : null;
    });
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
  }, []);
  const banner = __DEV__ && step !== null ? previewBanner(step, now - startedAt) : null;
  return { step: __DEV__ ? step : null, banner, next };
}

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const policy = useClientPolicy();
  const play = usePlayUpdate(policy.eski);
  const preview = usePreview();
  const locked = kilitlenmeliMi({
    durum: policy,
    duzeltmeHazir: play.decision === 'hemen',
    bekleyenYazim: bekleyenYazimSayisi(),
  });
  const banner = preview.banner ?? play.banner;
  const { update, restart } = play;
  const nextPreview = preview.next;
  const previewOn = preview.banner !== null;
  const policyOld = policy.eski;

  const onAction = useCallback(
    (a: BannerAction) => {
      if (previewOn) nextPreview();
      else if (a === 'yeniden-baslat') restart();
      else update(policyOld);
    },
    [previewOn, nextPreview, restart, update, policyOld],
  );
  const updateMandatory = useCallback(() => update(true), [update]);

  // Değer yalnız görünen durum değişince yenilenir (kalp atışı tüketicileri yeniden çizdirmesin).
  const bannerKey = JSON.stringify(banner);
  const value = useMemo<UpdateUi>(
    () => ({ banner, onAction, policyOld, locked, updateMandatory, previewStep: preview.step, nextPreview }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- banner, bannerKey ile izlenir
    [bannerKey, onAction, policyOld, locked, updateMandatory, preview.step, nextPreview],
  );
  return <UpdateUiContext.Provider value={value}>{children}</UpdateUiContext.Provider>;
}
