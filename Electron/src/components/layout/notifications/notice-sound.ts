/**
 * Yeni bildirim sesi — paket ve ses dosyası yok, Web Audio ile üretilen yumuşak "ding-dong":
 * iki sinüs tonu (E6 1318,5 Hz → B5 987,8 Hz), toplam ~0,55 sn, düşük ses seviyesi, üstel sönüm
 * (çan gibi; kare dalgalı okutma bipinden — `lib/scan-feedback.ts` — kulakla ayrışır).
 * AudioContext yoksa / askıdaysa / hata verirse sessizce geçer; hiçbir şeyi bozmaz.
 */

let ctx: AudioContext | null = null;

function audioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext;
  if (!Ctor) return null;
  try {
    ctx ??= new Ctor();
    // Etkileşim öncesi askıda kalabilir; resume reddederse yutulur (o sefer ses yok).
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}

const PEAK_GAIN = 0.06;

function bell(ac: AudioContext, freqHz: number, startS: number, durationS: number) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const t0 = ac.currentTime + startS;
  const t1 = t0 + durationS;
  osc.type = "sine";
  osc.frequency.value = freqHz;
  // Klik önleme: 10 ms yumuşak giriş, sonra üstel sönüm (çan kuyruğu).
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(PEAK_GAIN, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t1);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t1 + 0.02);
}

/** "Ding-dong": 1318,5 Hz (0–0,25 sn) + 987,8 Hz (0,17–0,55 sn). */
export function playNoticeSound(): void {
  try {
    const ac = audioCtx();
    if (!ac) return;
    bell(ac, 1318.5, 0, 0.25);
    bell(ac, 987.8, 0.17, 0.38);
  } catch {
    // Ses çalınamadı — bildirim yine görünür; sessizce geç.
  }
}
