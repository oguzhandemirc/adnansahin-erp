// Play güncelleme uyarısı — saf model: görünür şerit/kart, kendiliğinden indirme, geri sayım.
import { decidePlayUpdate, isIdle, type PlayDecisionInput, type PlayQuery } from './playUpdate';
import {
  AUTO_RESTART_COUNTDOWN_MS,
  AUTO_RESTART_QUIET_MS,
  PREVIEW_STEPS,
  autoDownloadKey,
  autoRestartPlan,
  bannerView,
  downloadPercent,
  playBanner,
  previewBanner,
  shouldAutoDownload,
  type AutoRestartPlan,
} from './playUpdateBanner';

const AVAILABLE: PlayQuery = { kind: 'var', immediateAllowed: true, flexibleAllowed: true, versionCode: 61 };
const NONE: AutoRestartPlan = { kind: 'yok' };

function decide(extra: Partial<PlayDecisionInput> = {}) {
  return decidePlayUpdate({
    moduleAvailable: true,
    installedFromPlay: true,
    online: true,
    query: AVAILABLE,
    mandatory: false,
    idle: true,
    ...extra,
  });
}

describe('sabitler', () => {
  it('geri sayım 10 sn, sessizlik 10 sn', () => {
    expect(AUTO_RESTART_COUNTDOWN_MS).toBe(10_000);
    expect(AUTO_RESTART_QUIET_MS).toBe(10_000);
  });
});

describe('autoRestartPlan — kendiliğinden yeniden başlatma', () => {
  const t0 = 5_000_000;
  const old = t0 - 10 * 60_000;

  it('uygun olunca 10’dan geri sayar, süre dolunca kurar', () => {
    expect(autoRestartPlan({ eligible: true, eligibleSince: t0, lastActivity: old, now: t0 })).toEqual({ kind: 'sayim', seconds: 10 });
    expect(autoRestartPlan({ eligible: true, eligibleSince: t0, lastActivity: old, now: t0 + 9_500 })).toEqual({ kind: 'sayim', seconds: 1 });
    expect(autoRestartPlan({ eligible: true, eligibleSince: t0, lastActivity: old, now: t0 + 10_000 })).toEqual({ kind: 'kur' });
  });

  it('NEGATİF: kuyrukta kayıt varken (boşta değil) asla kurmaz', () => {
    const eligible = isIdle('ModuleSelect', 1, 10 * 60_000);
    expect(eligible).toBe(false);
    expect(autoRestartPlan({ eligible, eligibleSince: t0, lastActivity: old, now: t0 + 60 * 60_000 })).toEqual({ kind: 'yok' });
  });

  it('NEGATİF: iş ekranında 90 sn dolmadan (yarım iş) asla kurmaz', () => {
    const eligible = isIdle('Tambur', 0, 30_000);
    expect(autoRestartPlan({ eligible, eligibleSince: t0, lastActivity: old, now: t0 + 60_000 })).toEqual({ kind: 'yok' });
  });

  it('NEGATİF: dokununca sayım iptal olur; sessizlik dolunca 10’dan yeniden başlar', () => {
    const touch = t0 + 4_000;
    expect(autoRestartPlan({ eligible: true, eligibleSince: t0, lastActivity: touch, now: touch + 1 })).toEqual({ kind: 'yok' });
    expect(autoRestartPlan({ eligible: true, eligibleSince: t0, lastActivity: touch, now: touch + AUTO_RESTART_QUIET_MS - 1 })).toEqual({ kind: 'yok' });
    expect(autoRestartPlan({ eligible: true, eligibleSince: t0, lastActivity: touch, now: touch + AUTO_RESTART_QUIET_MS })).toEqual({ kind: 'sayim', seconds: 10 });
  });

  it('uygunluk anı bilinmiyorsa sayım yok', () => {
    expect(autoRestartPlan({ eligible: true, eligibleSince: null, lastActivity: old, now: t0 })).toEqual({ kind: 'yok' });
  });
});

describe('playBanner — her ekranda görünür uyarı', () => {
  it("NEGATİF: Play'den kurulmamışsa hiçbir şey çizilmez", () => {
    const decision = decide({ installedFromPlay: false });
    const b = playBanner({ decision, query: AVAILABLE, idle: true, plan: NONE });
    expect(b).toEqual({ kind: 'yok' });
    expect(bannerView(b)).toBeNull();
  });

  it('iş ortasında da (boşta değil) yeni sürüm görünür', () => {
    const decision = decide({ idle: false });
    expect(playBanner({ decision, query: AVAILABLE, idle: false, plan: NONE })).toEqual({ kind: 'var' });
  });

  it('indiriliyor → yüzdeli', () => {
    const q: PlayQuery = { kind: 'indiriliyor', downloaded: 40, total: 100 };
    const b = playBanner({ decision: decide({ query: q }), query: q, idle: false, plan: NONE });
    expect(b).toEqual({ kind: 'iniyor', percent: 40 });
    expect(bannerView(b)?.strip).toBe('Yeni sürüm var · iniyor… %40');
    expect(bannerView(b)?.cardLabel).toBe('İniyor… %40');
    expect(bannerView(b)?.action).toBeNull();
  });

  it('indirildi + iş ortası → "işiniz bitince", tuşla elle başlatılabilir', () => {
    const q: PlayQuery = { kind: 'indirildi' };
    const b = playBanner({ decision: decide({ query: q, idle: false }), query: q, idle: false, plan: NONE });
    expect(b).toEqual({ kind: 'hazir', seconds: null, waitWork: true });
    const v = bannerView(b);
    expect(v?.strip).toBe('Yeni sürüm hazır — işiniz bitince yeniden başlatılacak');
    expect(v?.action).toBe('yeniden-baslat');
  });

  it('indirildi + sayım → geri sayım metni ve [Şimdi]', () => {
    const q: PlayQuery = { kind: 'indirildi' };
    const b = playBanner({ decision: decide({ query: q }), query: q, idle: true, plan: { kind: 'sayim', seconds: 7 } });
    const v = bannerView(b);
    expect(v?.strip).toBe('Güncelleme kuruluyor — 7… yeniden başlatılacak');
    expect(v?.stripLabel).toBe('Şimdi');
  });

  it('"Sonra" yok: hiçbir görünümde erteleme tuşu yok', () => {
    for (const b of PREVIEW_STEPS) {
      const v = bannerView(b);
      expect([v?.stripLabel, v?.cardLabel]).not.toContain('Sonra');
    }
  });
});

describe('shouldAutoDownload — indirme kendiliğinden başlar', () => {
  it('esnek izinli + boşta → başlat; aynı sürüm için bir kez', () => {
    expect(shouldAutoDownload(AVAILABLE, true, null)).toBe(true);
    expect(shouldAutoDownload(AVAILABLE, true, autoDownloadKey(AVAILABLE))).toBe(false);
  });
  it('iş ortasında Play onay penceresi açılmaz', () => {
    expect(shouldAutoDownload(AVAILABLE, false, null)).toBe(false);
  });
  it('esnek izinli değilse (yalnız tam ekran) kendiliğinden başlamaz', () => {
    expect(shouldAutoDownload({ kind: 'var', immediateAllowed: true, flexibleAllowed: false }, true, null)).toBe(false);
    expect(shouldAutoDownload({ kind: 'indiriliyor' }, true, null)).toBe(false);
    expect(shouldAutoDownload(null, true, null)).toBe(false);
  });
});

describe('downloadPercent', () => {
  it('bayt yoksa ya da toplam 0 ise null; sınırlar 0..100', () => {
    expect(downloadPercent()).toBeNull();
    expect(downloadPercent(5, 0)).toBeNull();
    expect(downloadPercent(1, 3)).toBe(33);
    expect(downloadPercent(200, 100)).toBe(100);
  });
});

describe('previewBanner — geliştirme önizlemesi', () => {
  it('var → iniyor %40 → hazır + canlı sayım (sıfıra inmez) → hazır bekliyor → bitti', () => {
    expect(previewBanner(0, 0)).toEqual({ kind: 'var' });
    expect(previewBanner(1, 0)).toEqual({ kind: 'iniyor', percent: 40 });
    expect(previewBanner(2, 3_200)).toEqual({ kind: 'hazir', seconds: 7, waitWork: false });
    expect(previewBanner(2, 60_000)).toEqual({ kind: 'hazir', seconds: 1, waitWork: false });
    expect(previewBanner(3, 0)).toEqual({ kind: 'hazir', seconds: null, waitWork: true });
    expect(previewBanner(4, 0)).toEqual({ kind: 'yok' });
  });
});
