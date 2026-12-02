// Play güncelleme uyarısının saf modeli — şerit (her ekran) + ana menü kartı + kendiliğinden
// yeniden başlatma geri sayımı. Kullanıcı kararı 2026-12-02: uyarı her ekranda görünür, "Sonra"
// yok; indirme boşta kendiliğinden başlar; kurulum yalnız boşta + kuyruk boşken, görünür 10 sn
// geri sayımla kendiliğinden yapılır. Yan etki yok; kanca `hooks/usePlayUpdate.ts`.
import type { PlayDecision, PlayQuery } from './playUpdate';

/** Kendiliğinden yeniden başlatmadan önceki görünür geri sayım — TEK yer. */
export const AUTO_RESTART_COUNTDOWN_MS = 10_000;

/**
 * Son dokunmadan sonra bu kadar sessizlik olmadan sayım başlamaz. Boşta ekranında (ana menü)
 * dokunmak sayımı iptal eder; bu süre dokunulmadan geçince sayım yeniden 10'dan başlar.
 */
export const AUTO_RESTART_QUIET_MS = 10_000;

export type UpdateBanner =
  | { kind: 'yok' }
  | { kind: 'var' }
  | { kind: 'iniyor'; percent: number | null }
  /** seconds: görünür geri sayım (null = sayım yok); waitWork: iş ortası ya da kuyruk dolu. */
  | { kind: 'hazir'; seconds: number | null; waitWork: boolean };

export type AutoRestartPlan = { kind: 'yok' } | { kind: 'sayim'; seconds: number } | { kind: 'kur' };

export interface AutoRestartInput {
  /** İndirildi VE boşta (boşta tanımı gönderilmemiş kaydı da kapsar) VE uygulama önde. */
  eligible: boolean;
  /** Uygunluğun başladığı an (epoch ms); uygun değilken null. */
  eligibleSince: number | null;
  lastActivity: number;
  now: number;
}

/** Sayım, uygunluk + sessizlikten sonra başlar; dokunma (lastActivity) onu geri iter. */
export function autoRestartPlan(i: AutoRestartInput): AutoRestartPlan {
  if (!i.eligible || i.eligibleSince === null) return { kind: 'yok' };
  const start = Math.max(i.eligibleSince, i.lastActivity + AUTO_RESTART_QUIET_MS);
  if (i.now < start) return { kind: 'yok' };
  const left = start + AUTO_RESTART_COUNTDOWN_MS - i.now;
  if (left <= 0) return { kind: 'kur' };
  return { kind: 'sayim', seconds: Math.ceil(left / 1000) };
}

/** İndirme yüzdesi; bayt bilgisi yoksa null (metin yüzdesiz "iniyor…" der). */
export function downloadPercent(downloaded?: number, total?: number): number | null {
  if (typeof downloaded !== 'number' || typeof total !== 'number' || !(total > 0)) return null;
  return Math.max(0, Math.min(100, Math.floor((downloaded / total) * 100)));
}

/**
 * Esnek indirme kendiliğinden başlasın mı. Play esnek akışta önce kendi onay penceresini açar;
 * pencere işi kesmesin diye yalnız boştayken, aynı sürüm için oturumda BİR kez sorulur.
 */
export function shouldAutoDownload(q: PlayQuery | null, idle: boolean, askedKey: string | null): boolean {
  if (!q || q.kind !== 'var' || !q.flexibleAllowed || !idle) return false;
  return askedKey !== autoDownloadKey(q);
}

export function autoDownloadKey(q: PlayQuery): string {
  return q.kind === 'var' ? `v${q.versionCode ?? '?'}` : q.kind;
}

export interface BannerInput {
  decision: PlayDecision;
  query: PlayQuery | null;
  idle: boolean;
  plan: AutoRestartPlan;
}

/** Karar + Play durumu → görünecek uyarı. 'yok' kararı (Play dışı, çevrimdışı, güncel) → çizilmez. */
export function playBanner(i: BannerInput): UpdateBanner {
  if (i.decision === 'yok') return { kind: 'yok' };
  const q = i.query;
  if (q?.kind === 'indiriliyor') return { kind: 'iniyor', percent: downloadPercent(q.downloaded, q.total) };
  if (q?.kind === 'indirildi') {
    return { kind: 'hazir', seconds: i.plan.kind === 'sayim' ? i.plan.seconds : null, waitWork: !i.idle };
  }
  return { kind: 'var' };
}

export type BannerAction = 'guncelle' | 'yeniden-baslat';

export interface BannerView {
  /** Şerit metni (tek satır). */
  strip: string;
  /** Kartın alt satırı. */
  detail: string;
  /** null = tuş yok (indirme sürüyor) — kartta pasif tuş durum metnini taşır. */
  action: BannerAction | null;
  stripLabel: string;
  cardLabel: string;
}

/** `İ` küçültülürse birleşik nokta doğar — iki biçim açık yazılır. */
function iniyorText(percent: number | null, start: 'İ' | 'i'): string {
  return percent === null ? `${start}niyor…` : `${start}niyor… %${percent}`;
}

function hazirView(seconds: number | null, waitWork: boolean): BannerView {
  if (seconds !== null) {
    return {
      strip: `Güncelleme kuruluyor — ${seconds}… yeniden başlatılacak`,
      detail: 'Ekrana dokunursanız bekler.',
      action: 'yeniden-baslat',
      stripLabel: 'Şimdi',
      cardLabel: `Şimdi yeniden başlat (${seconds})`,
    };
  }
  return {
    strip: waitWork
      ? 'Yeni sürüm hazır — işiniz bitince yeniden başlatılacak'
      : 'Yeni sürüm hazır — yeniden başlatılacak',
    detail: waitWork ? 'İşiniz bitince kendiliğinden kurulur.' : 'Birazdan kendiliğinden kurulur.',
    action: 'yeniden-baslat',
    stripLabel: 'Yeniden başlat',
    cardLabel: 'Yeniden başlat',
  };
}

/** Uyarının metinleri; 'yok' → null (hiçbir şey çizilmez). */
export function bannerView(b: UpdateBanner): BannerView | null {
  switch (b.kind) {
    case 'var':
      return {
        strip: 'Yeni sürüm var',
        detail: 'Google Play’den gelir; işiniz kesilmez.',
        action: 'guncelle',
        stripLabel: 'Güncelle',
        cardLabel: 'Güncelle',
      };
    case 'iniyor':
      return {
        strip: `Yeni sürüm var · ${iniyorText(b.percent, 'i')}`,
        detail: 'Arka planda iniyor; çalışmaya devam edin.',
        action: null,
        stripLabel: '',
        cardLabel: iniyorText(b.percent, 'İ'),
      };
    case 'hazir':
      return hazirView(b.seconds, b.waitWork);
    default:
      return null;
  }
}

/** Geliştirme önizlemesi (yalnız `__DEV__`): sırayla gösterilen sahte durumlar. */
export const PREVIEW_STEPS: readonly UpdateBanner[] = [
  { kind: 'var' },
  { kind: 'iniyor', percent: 40 },
  { kind: 'hazir', seconds: 10, waitWork: false },
  { kind: 'hazir', seconds: null, waitWork: true },
];

/** Önizlemede sayım canlı akar ama sıfıra inmez (gerçek kurulum çağrılmaz). */
export function previewBanner(step: number, elapsedMs: number): UpdateBanner {
  const b = PREVIEW_STEPS[step] ?? { kind: 'yok' };
  if (b.kind !== 'hazir' || b.seconds === null) return b;
  return { ...b, seconds: Math.max(1, b.seconds - Math.floor(elapsedMs / 1000)) };
}
