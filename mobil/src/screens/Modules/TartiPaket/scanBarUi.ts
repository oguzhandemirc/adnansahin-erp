// =============================================================================
// Sevkiyat ekranlarının alt menüsü — donanım okuyuculu el terminali (PM68) düzeni.
// Donanım modunda ekran tetik okumasını ZATEN dinler (`listenWhileHidden`); "Okut"
// tuşu yalnız "tuşa bas" penceresi açardı → menüden çıkar, yerine menünün üstünde
// tek satır ipucu. Kamera modunda menü bugünküyle aynı.
// =============================================================================
import type { BottomAction } from '../../../components/BottomActionBar';

/** Okut tuşunun menü anahtarı (cari, parti ve parti-paketleme ekranlarında ortak). */
export const SCAN_ACTION_KEY = 'okut';

/** Cari ve parti listesinin tetik ipucu. */
export const ENTRY_TRIGGER_HINT = 'Tetik tuşuyla çuval ya da top okut';

export function barActionsFor<T extends Pick<BottomAction, 'key'>>(actions: readonly T[], hardware: boolean): T[] {
  return hardware ? actions.filter((a) => a.key !== SCAN_ACTION_KEY) : [...actions];
}

export interface LotHints {
  /** Mevcut tek satır (sevk engeli `warn` ya da aktif çuval `info`). */
  hint: { text: string; tone: 'warn' | 'info' } | null;
  /** Donanım modunda menünün hemen üstündeki tetik ipucu; kamera modunda null. */
  scanHint: string | null;
}

/** Parti görünümü ipuçları. Donanım modunda aktif çuval bilgisi tetik ipucuna taşınır (tekrar yazılmaz). */
export function lotHintsFor(p: { shipHint: string | null | undefined; activeLabel: string | null; hardware: boolean }): LotHints {
  const warn = p.shipHint ? { text: p.shipHint, tone: 'warn' as const } : null;
  if (p.hardware) {
    return {
      hint: warn,
      scanHint: p.activeLabel ? `Tuşla okut → ${p.activeLabel}` : 'Tuşla okut — ilk çuval açılır',
    };
  }
  return {
    hint: warn ?? (p.activeLabel ? { text: `Okutma → ${p.activeLabel}`, tone: 'info' } : null),
    scanHint: null,
  };
}
