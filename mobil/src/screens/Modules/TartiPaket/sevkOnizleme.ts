// =============================================================================
// SEVKİYAT KUR — önizleme adımı ve sunucu yanıtı (saf; `sevkOnizleme.test.ts`).
// Türev sayıların otoritesi SUNUCU önizlemesidir (`POST /shipping/shipments/preview`);
// istemci yalnız eldeki çuval satırlarını tek geçişte toplar, hesap uydurmaz.
// =============================================================================

/**
 * Sunucunun kurulum reddi metni → tablette uygulanabilir Türkçe neden. `orderCoverage=block`
 * (409 `ORDER_COVERAGE`) masaüstündeki "Siparişsiz/fazla mal" kutusunu işaret eder; tablette
 * o kutu yok (2026-12-02) — çare siparişin işaretini kaldırmaktır (sevk siparişsiz gider).
 */
export function shipmentErrorText(message: string): string {
  const m = message.trim();
  const fixed = m.replace(/\s*Devam etmek için 'Siparişsiz\/fazla mal' kutusunu işaretleyin\.?/u, '');
  if (fixed !== m) return `${fixed} Siparişin işaretini kaldırırsanız sevk siparişsiz gider.`;
  return m || 'Sevkiyat kurulamadı.';
}

// ── Önizleme adımı ───────────────────────────────────────────────────────────

/** Önizleme listesindeki çuval satırı (sunucu `preview.sacks[]` — çuval no · top · metre · kg). */
export interface PreviewSackRow {
  id: string;
  sackNo: string;
  rollCount: number;
  meters: number;
  weightKg: number | null;
}

const SACK_NO_ORDER = new Intl.Collator('tr', { numeric: true });

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Sunucu satırlarını (tip `unknown[]`) savunmalı okur; kimliksiz satır düşer. Sıra çuval no'ya
 * göre (operatör çuvalı numarasından bulur) — sunucu sırası garanti değil.
 */
export function previewSackRows(raw: readonly unknown[] | undefined): PreviewSackRow[] {
  const rows: PreviewSackRow[] = [];
  for (const r of raw ?? []) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== 'string') continue;
    rows.push({
      id: o.id,
      sackNo: typeof o.sackNo === 'string' ? o.sackNo : '—',
      rollCount: num(o.rollCount),
      meters: num(o.totalMeters),
      weightKg: o.weightKg == null ? null : num(o.weightKg),
    });
  }
  return rows.sort((a, b) => SACK_NO_ORDER.compare(a.sackNo, b.sackNo));
}

export interface PreviewTotals {
  sackCount: number;
  rollCount: number;
  meters: number;
  /** Tartılı çuvalların toplamı; hiç tartı yoksa null. */
  kg: number | null;
}

/**
 * Özet — TEK geçiş. Çuval sayısı ve metre sunucu toplamından (otorite); top ve kg eldeki
 * satırlardan toplanır (sunucu toplamında yok). Render'da yeniden hesaplanmaz (çağıran memo'lar).
 */
export function previewTotals(rows: readonly PreviewSackRow[], server?: { sackCount: number; totalMeters: number }): PreviewTotals {
  let rollCount = 0;
  let meters = 0;
  let kg = 0;
  let anyKg = false;
  for (const r of rows) {
    rollCount += r.rollCount;
    meters += r.meters;
    if (r.weightKg != null) {
      kg += r.weightKg;
      anyKg = true;
    }
  }
  return {
    sackCount: server ? server.sackCount : rows.length,
    rollCount,
    meters: Math.round((server ? server.totalMeters : meters) * 10) / 10,
    kg: anyKg ? Math.round(kg * 10) / 10 : null,
  };
}

const fmt1 = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

/** "3 çuval · 12 top · 1.234 m · 56,5 kg" (kg yoksa yazılmaz). */
export function previewSummaryText(t: PreviewTotals): string {
  const parts = [`${t.sackCount} çuval`, `${t.rollCount} top`, `${fmt1(t.meters)} m`];
  if (t.kg != null) parts.push(`${fmt1(t.kg)} kg`);
  return parts.join(' · ');
}

/** Sipariş seçildiyse hangi satıra ne kadar yazılacağı (sunucu tahsisi, aynen). */
export function orderAllocLines(
  lines: readonly { lineId: string; orderNumber: string; item: string; color: string | null; need: number; allocated: number }[],
): { key: string; head: string; qty: string; full: boolean }[] {
  return lines.map((l) => ({
    key: l.lineId,
    head: `${l.orderNumber} · ${l.item}${l.color ? ` · ${l.color}` : ''}`,
    qty: `${fmt1(num(l.allocated))} / ${fmt1(num(l.need))} m`,
    full: num(l.allocated) + 0.5 >= num(l.need),
  }));
}

export interface PreviewNote {
  key: string;
  tone: 'warning' | 'danger';
  text: string;
}

/**
 * Sunucunun "sipariş seçilmedi" uyarıları (`orderRequirement` warn/block). Tablet sipariş
 * işaretlenmeyince `orderless:true` beyan eder — sunucu kurulumda susar, önizlemede de susmalı.
 */
const ORDERLESS_NOISE = [/^Sipariş seçilmedi/u, /^Bu kurulumda sevkiyat siparişe bağlanmalı/u];

/**
 * Önizleme uyarıları TEK blok, kısa: sunucu uyarıları + tartısız + notlu + içerik uyuşmazlığı.
 * En çok `max` satır; artan sayı `more` ile söylenir. `tone`: mükerrer/tartısız kırmızı.
 */
export function previewNotes(
  i: {
    serverWarnings: readonly string[];
    hasOrders: boolean;
    unweighed: string | null;
    noted: readonly { id: string; sackNo: string; notes: string | null }[];
    mismatch: { title: string; lines: readonly { key: string; barcode: string; message: string }[] } | null;
  },
  max = 6,
): { notes: PreviewNote[]; more: number } {
  const all: PreviewNote[] = [];
  if (i.unweighed) all.push({ key: 'unweighed', tone: 'danger', text: i.unweighed });
  i.serverWarnings.forEach((w, n) => {
    if (!i.hasOrders && ORDERLESS_NOISE.some((re) => re.test(w))) return;
    all.push({ key: `w${n}`, tone: /mükerrer/iu.test(w) ? 'danger' : 'warning', text: w });
  });
  for (const s of i.noted) all.push({ key: `n${s.id}`, tone: 'warning', text: `${s.sackNo} notu: ${s.notes ?? ''}` });
  if (i.mismatch) {
    all.push({ key: 'mm', tone: 'warning', text: i.mismatch.title });
    for (const l of i.mismatch.lines) all.push({ key: `mm${l.key}`, tone: 'warning', text: `${l.barcode} — ${l.message}` });
  }
  return { notes: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/** Çuval içeriği satırı (toplar: kumaş · renk · metre · barkod) — havuz verisi ya da tek çuval ucu. */
export function sackContentLines(
  rolls: readonly { id: string; barcode: string | null; currentQty: number | string; item: { name: string }; color: { name: string } | null }[],
): { key: string; title: string; meters: string; barcode: string }[] {
  return rolls.map((r) => ({
    key: r.id,
    title: `${r.item.name}${r.color ? ` · ${r.color.name}` : ''}`,
    meters: `${fmt1(num(r.currentQty))} m`,
    barcode: r.barcode ?? '—',
  }));
}
