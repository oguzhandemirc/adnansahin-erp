// =============================================================================
// Parti görünümünde çuval satırının AÇIK/KAPALI durumu (saf; `sackExpand.test.ts`).
// 2026-12-02 kullanıcı kararı: aktif çuval kendiliğinden AÇIK gelir (yeni çuval açılınca,
// okutmayla aktif değişince) — okutulan topu görmek için oka basmak gerekmez. Kullanıcı
// elle kapattıysa AYNI çuval için zorla yeniden açılmaz; aktif başka çuvala geçince
// kendiliğinden açılmış (kullanıcının dokunmadığı) önceki çuval kapanır (liste kısa kalır).
// =============================================================================

export interface SackExpandState {
  /** Açık satırlar. */
  open: ReadonlySet<string>;
  /** En son işlenen aktif çuval — aynı id tekrar gelirse hiçbir şey yapılmaz. */
  seen: string | null;
  /** Kendiliğinden açılan ve kullanıcının henüz dokunmadığı çuval (aktif değişince kapanır). */
  autoOpened: string | null;
}

export const EMPTY_EXPAND: SackExpandState = { open: new Set(), seen: null, autoOpened: null };

/** Aktif çuval değişti: yeni aktif açılır, kendiliğinden açılmış önceki kapanır. */
export function expandForActive(s: SackExpandState, activeId: string | null): SackExpandState {
  if (activeId === s.seen) return s;
  const open = new Set(s.open);
  if (s.autoOpened && s.autoOpened !== activeId) open.delete(s.autoOpened);
  let autoOpened: string | null = null;
  if (activeId && !open.has(activeId)) {
    open.add(activeId);
    autoOpened = activeId;
  }
  return { open, seen: activeId, autoOpened };
}

/**
 * Satıra dokunuldu (dokunuş o çuvalı aynı zamanda AKTİF yapar): açık/kapalı tersine döner,
 * çuval kullanıcının kararına geçer ve `seen` olur → ardından gelen aktifleşme onu yeniden açmaz.
 * Başka satıra geçildiyse kendiliğinden açılmış önceki çuval kapanır (aktif değişimiyle aynı kural).
 */
export function toggleExpand(s: SackExpandState, id: string): SackExpandState {
  const open = new Set(s.open);
  if (s.autoOpened && s.autoOpened !== id) open.delete(s.autoOpened);
  if (open.has(id)) open.delete(id);
  else open.add(id);
  return { open, seen: id, autoOpened: null };
}
