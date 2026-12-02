// =============================================================================
// SEVKİYAT KUR (tablet) — Paketleme parti görünümü + "Sevkiyat Kur" ekranının saf kararları.
// Masaüstü emsali: `Electron/src/pages/Operations/SackContentEdit/CreateShipmentDialog.tsx`
// (+ `ShipmentSackCountField`, `ShipmentPreviewPanel`, `ContentMismatchBanner`). Ekranlar
// yalnız çizer; "ne gönderilir / düğme ne zaman açılır" burada ve `sevkKur.test.ts`te.
// =============================================================================
import type { PackingGroupSummary, PoolSack, SackMismatchSignal, ShipmentDestination } from '../../../services/packing.service';
import type { SevkKurSack } from '../../../navigation/types';
import { POOL_LOT } from './sevkGiris';

/**
 * Parti görünümü (sade) mü? YALNIZ rota `packingGroupId` taşıyorsa — Sevkiyat girişinin
 * parti adımından ya da okut-atla yolundan gelinmiştir. Parametresiz giriş bugünkü
 * görünümde ve davranışta kalır (tam özet kartı, grup çipleri, eski "Hemen Sevk Et").
 */
export function isLotView(packingGroupId: string | null | undefined): boolean {
  return typeof packingGroupId === 'string' && packingGroupId.length > 0;
}

/** Ekran alt başlığı: parti adı · kodu, havuz için "Partisiz çuvallar". */
export function lotSubtitle(
  packingGroupId: string,
  groups: readonly Pick<PackingGroupSummary, 'id' | 'name' | 'code'>[],
): string {
  if (packingGroupId === POOL_LOT) return 'Partisiz çuvallar';
  const g = groups.find((x) => x.id === packingGroupId);
  if (!g) return 'Sevk partisi';
  return g.code && g.code !== g.name ? `${g.name} · ${g.code}` : g.name;
}

/**
 * "Yeni Çuval" / ilk okutmada otomatik açılan çuvalın partisi. Parti görünümünde ve
 * gerçek bir parti seçiliyken parti id'si; havuzda (`none`) ya da parametresiz
 * görünümde YOK (partisiz doğar = bugünkü davranış). Parti modu kapalıyken sunucu
 * `packingGroupId`yi 400 ile reddeder — o yüzden mod kapısı da buradadır.
 */
export function openSackGroupId(input: { lotView: boolean; lotMode: boolean; packingGroupId: string | null | undefined }): string | undefined {
  if (!input.lotView || !input.lotMode) return undefined;
  const id = input.packingGroupId;
  return id && id !== POOL_LOT ? id : undefined;
}

/**
 * Parti görünümünün çuval kümesi — parti SABİTTİR: bayrağa ve canlı grup listesine
 * bakılmaz. (Grup süzgeci bayrak yüklenmeden ya da parti listede yokken "Tümü"ye
 * düşer; parti başlığı altında carinin tüm çuvallarını göstermek ve "Sevk Et"e
 * vermek yanlış kümeyi sevk ettirirdi.)
 */
export function sacksOfLot<T extends { packingGroupId?: string | null }>(sacks: readonly T[], packingGroupId: string): T[] {
  if (packingGroupId === POOL_LOT) return sacks.filter((s) => (s.packingGroupId ?? null) === null);
  return sacks.filter((s) => s.packingGroupId === packingGroupId);
}

/** Sevke hazır çuval = içinde top ya da kartela olan (boş çuval sevkiyata girmez). */
export function readySacks<T extends Pick<PoolSack, 'rollCount' | 'swatchCount'>>(sacks: readonly T[]): T[] {
  return sacks.filter((s) => s.rollCount + s.swatchCount > 0);
}

type TotalsSack = Pick<PoolSack, 'rollCount' | 'swatchCount' | 'weightKg' | 'totalQty'>;

export interface LotTotals {
  sackCount: number;
  rollCount: number;
  swatchCount: number;
  /** Çuvallardaki topların metrajı (m). */
  totalQty: number;
  /** Tartılı çuvalların toplamı; hiç tartı yoksa null ("tartılmadı"). */
  totalKg: number | null;
}

/** Seçili partinin (görünür kümenin) toplamı — carinin tamamı DEĞİL. */
export function lotTotals(sacks: readonly TotalsSack[]): LotTotals {
  let rollCount = 0;
  let swatchCount = 0;
  let qty = 0;
  let kg = 0;
  let anyKg = false;
  for (const s of sacks) {
    rollCount += s.rollCount;
    swatchCount += s.swatchCount;
    qty += s.totalQty ?? 0;
    if (s.weightKg != null) {
      kg += s.weightKg;
      anyKg = true;
    }
  }
  return {
    sackCount: sacks.length,
    rollCount,
    swatchCount,
    totalQty: Math.round(qty * 100) / 100,
    totalKg: anyKg ? Math.round(kg * 10) / 10 : null,
  };
}

const oneDecimal = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

/** Şerit metni: "N çuval · N top · N m · N kg" (kartela varsa eklenir, tartı yoksa "tartılmadı"). */
export function lotTotalsText(t: LotTotals): string {
  const parts = [`${t.sackCount} çuval`, `${t.rollCount} top`];
  if (t.swatchCount > 0) parts.push(`${t.swatchCount} kartela`);
  parts.push(`${oneDecimal(t.totalQty)} m`);
  parts.push(t.totalKg != null ? `${oneDecimal(t.totalKg)} kg` : 'tartılmadı');
  return parts.join(' · ');
}

// ── Sevkiyat Kur ekranı ──────────────────────────────────────────────────────

/** Araca yüklenen çuval adedi (isteğe bağlı 1–9999). Boş = beyan yok. Geçersiz değer YAZILMAZ. */
export function parseManualSackCount(text: string): { value: number | null; invalid: boolean } {
  const t = text.trim();
  if (t === '') return { value: null, invalid: false };
  if (!/^\d+$/.test(t)) return { value: null, invalid: true };
  const n = Number.parseInt(t, 10);
  if (n < 1 || n > 9999) return { value: null, invalid: true };
  return { value: n, invalid: false };
}

/**
 * Sevkiyatın şubesi — masaüstü gibi ÇUVALDAN kilitlenir: çuvallarda tek şube varsa o,
 * hiç yoksa rota şubesi; birden çok şube = çakışma (bir sevkiyat tek şubeye kurulur).
 */
export function resolveBranch(
  sacks: readonly Pick<PoolSack, 'branch'>[],
  routeBranchId: string | null,
): { branchId: string | null; branchName: string | null; conflict: boolean } {
  const ids = [...new Set(sacks.filter((s) => s.branch).map((s) => s.branch!.id))];
  if (ids.length > 1) return { branchId: null, branchName: null, conflict: true };
  if (ids.length === 1) {
    const b = sacks.find((s) => s.branch?.id === ids[0])!.branch!;
    return { branchId: b.id, branchName: b.name, conflict: false };
  }
  return { branchId: routeBranchId, branchName: null, conflict: false };
}

/** Masaüstü `CreateShipmentDialog` çakışma metni (aynen). */
export const CUSTOMER_CONFLICT_TEXT = 'Seçili çuvallar farklı müşterilere ait — bir sevkiyat tek müşteriye kurulur.';

/**
 * Sevkiyatın müşterisi — masaüstü gibi ÇUVALDAN kilitlenir: müşterili çuvallarda tek cari
 * varsa o (müşterisiz çuvallar ona katılır), hiç yoksa operatör seçer, birden çok cari =
 * çakışma (sevkiyat tek müşteriye kurulur; seçici çizilmez).
 */
export function kurCustomerLock(sacks: readonly Pick<SevkKurSack, 'customer'>[]): {
  lockedId: string | null;
  lockedName: string | null;
  conflict: boolean;
} {
  const ids = [...new Set(sacks.filter((s) => s.customer).map((s) => s.customer!.id))];
  if (ids.length > 1) return { lockedId: null, lockedName: null, conflict: true };
  if (ids.length === 1) return { lockedId: ids[0], lockedName: sacks.find((s) => s.customer?.id === ids[0])!.customer!.name, conflict: false };
  return { lockedId: null, lockedName: null, conflict: false };
}

/**
 * Müşteri satırının başı + sipariş ipucu. Çakışmada satır "Farklı müşteriler" der (kilitli
 * cari adı yok) ve "önce müşteri seçin" ipucu çizilmez —
 * çare seçim değil, çuval kümesini düzeltmektir (üstteki kırmızı uyarı).
 */
export function kurCustomerView(i: { conflict: boolean; pickable: boolean; customerName: string | null; customerId: string | null }): {
  head: 'conflict' | 'pick' | 'locked';
  label: string;
  tag: string | null;
  orderHint: boolean;
} {
  if (i.conflict) return { head: 'conflict', label: 'Farklı müşteriler', tag: 'tek müşteriye kurulur', orderHint: false };
  if (i.pickable) return { head: 'pick', label: i.customerName ?? 'Hedef müşteri ara/seç…', tag: null, orderHint: !i.customerId };
  // Kilitli cari teknik etiket taşımaz (2026-12-02: "çuvaldan · kilitli" kalktı) — tek satır başlık.
  return { head: 'locked', label: i.customerName ?? '…', tag: null, orderHint: !i.customerId };
}

/** Kur ekranının tek satır başlığı: "DECO HOME · Şube · Partisiz çuvallar" (boş parçalar düşer). */
export function kurHeadline(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((p): p is string => !!p && p.trim().length > 0).join(' · ');
}

/** Cari havuzu (`/pool/sacks`) çuvalı → Sevkiyat Kur çuvalı (carisi rotanın carisi). */
export function poolToKurSacks(
  sacks: readonly Pick<PoolSack, 'id' | 'sackNo' | 'weightKg' | 'notes' | 'branch'>[],
  customer: { id: string; name: string } | null,
): SevkKurSack[] {
  return sacks.map((s) => ({ id: s.id, sackNo: s.sackNo, weightKg: s.weightKg, notes: s.notes, branch: s.branch, customer }));
}

/**
 * "Sevk Et" açılma koşulu — masaüstü `canCreate` ile AYNI: müşteri var, çakışma yok,
 * istek uçuşta değil, yön belli. Uyarılar (not, uyuşmazlık, tartısız) ENGELLEMEZ;
 * tartı kapısı sunucudadır. Ek olarak sevk edilecek çuval olmalı ve kurulmuş bir
 * sevkiyat ikinci kez gönderilmez (ikinci dokunuş yeni deneme olup 409 alırdı).
 */
export function createGate(input: {
  customerId: string | null | undefined;
  sackCount: number;
  branchConflict: boolean;
  destination: ShipmentDestination | null;
  destinationLoading: boolean;
  pending: boolean;
  created: boolean;
  /** Çuvallar farklı carilere ait (liste yolu). */
  customerConflict?: boolean;
  /** Müşteri ekranda seçilebilir (çuvallar müşterisiz). */
  customerPickable?: boolean;
}): { enabled: boolean; reason: string | null } {
  if (input.created) return { enabled: false, reason: 'Sevkiyat kuruldu.' };
  if (input.pending) return { enabled: false, reason: 'İşleniyor…' };
  if (input.customerConflict) return { enabled: false, reason: CUSTOMER_CONFLICT_TEXT };
  if (!input.customerId) {
    return { enabled: false, reason: input.customerPickable ? 'Hedef müşteriyi seçin.' : 'Müşteri yok — çuval bir cariye bağlı olmalı.' };
  }
  if (input.branchConflict) return { enabled: false, reason: 'Çuvallar farklı şubelere ait — bir sevkiyat tek şubeye kurulur.' };
  if (input.sackCount <= 0) return { enabled: false, reason: 'Sevk edilecek dolu çuval yok.' };
  if (input.destination == null) {
    return { enabled: false, reason: input.destinationLoading ? 'Sevk yönü okunuyor…' : 'Sevk yönünü seçin (Yurtiçi / Yurtdışı).' };
  }
  return { enabled: true, reason: null };
}

export interface CreateShipmentInput {
  sackIds: string[];
  customerId: string;
  branchId: string | null;
  orderIds: ReadonlySet<string> | readonly string[];
  destination: ShipmentDestination | null;
  chosen: boolean;
  clientToken: string;
}

/**
 * `POST /shipping/shipments` gövdesi — masaüstü `sackHubService.createShipment` ile aynı
 * sözleşme. "Siparişsiz devam et" anahtarı YOK (2026-12-02): sipariş işaretlenmediyse sevk
 * siparişsiz gider ve niyet beyanı `orderless: true` istemcide kendiliğinden konur (sunucu
 * `orderRequirement`/`orderCoverage` kapıları beyanı tanır); siparişliyse yalnız `orderIds`.
 * `destinationChosen` yalnız operatör ilk seçimi açıkça yaptıysa.
 */
export function buildCreateShipmentBody(i: CreateShipmentInput) {
  const ids = [...i.orderIds];
  const orderless = ids.length === 0;
  return {
    sackIds: i.sackIds,
    customerId: i.customerId,
    ...(i.branchId ? { branchId: i.branchId } : {}),
    ...(orderless ? {} : { orderIds: ids }),
    ...(i.destination ? { destination: i.destination } : {}),
    ...(i.chosen ? { destinationChosen: true as const } : {}),
    clientToken: i.clientToken,
    ...(orderless ? { orderless: true as const } : {}),
  };
}

/** Önizleme isteğinin sipariş kümesi — sıralı, sorgu anahtarına girer (boş = siparişsiz). */
export function previewOrderIds(orderIds: ReadonlySet<string>): string[] {
  return [...orderIds].sort();
}

/** Çoklu sipariş seçimi aç/kapa (masaüstü `toggleOrder`). */
export function toggleId(prev: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Sipariş bölümü başlığı: seçim yoksa siparişsiz gideceği söylenir. */
export function orderSectionTitle(selectedCount: number): string {
  return selectedCount > 0 ? `Sipariş · ${selectedCount} seçili` : 'Sipariş (seçilmezse siparişsiz gider)';
}

/** Sipariş satırının iki satırı: "1 kalem · 249 m açık" / "Kumaş · Renk +1 · termin 05.12.2026". */
export function orderRowText(o: {
  order: { deadline: string | null };
  lines: readonly { openQty: number | string; item: { name: string }; color: { name: string } | null }[];
}): { meta: string; detail: string } {
  let open = 0;
  for (const l of o.lines) open += Math.max(0, Number(l.openQty) || 0);
  const first = o.lines[0];
  const name = first ? `${first.item.name}${first.color ? ` · ${first.color.name}` : ''}` : '';
  const more = o.lines.length > 1 ? ` +${o.lines.length - 1}` : '';
  const due = o.order.deadline ? fmtDay(o.order.deadline) : '';
  return {
    meta: `${o.lines.length} kalem · ${Math.round(open)} m açık`,
    detail: [name + more, due ? `termin ${due}` : ''].filter(Boolean).join(' · '),
  };
}

function fmtDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

/** Tartısız çuval uyarısı — masaüstü koşulu: yurtdışı ya da "tüm çuvallar tartılı" ayarı. */
export function unweighedWarning(input: {
  destination: ShipmentDestination | null;
  weighRequired: boolean;
  sacks: readonly Pick<PoolSack, 'weightKg'>[];
}): string | null {
  if (input.destination !== 'EXPORT' && !input.weighRequired) return null;
  const n = input.sacks.filter((s) => s.weightKg == null).length;
  if (n === 0) return null;
  const why = input.destination === 'EXPORT' ? 'yurtdışı sevkte tüm çuvallar tartılı olmalı' : 'bu kurulumda sevk öncesi tüm çuvallar tartılmalı';
  return `${n} çuval tartılmadı — ${why}, aksi halde sunucu reddeder. Tartılı çuvala sonradan top eklendiyse kg sıfırlanmıştır — yeniden tartın.`;
}

/** Notlu çuvallar (sevki ENGELLEMEZ; "bu çuvalı sevke koymayın" gibi notlar burada görülür). */
export function notedSacks<T extends Pick<PoolSack, 'notes'>>(sacks: readonly T[]): T[] {
  return sacks.filter((s) => !!s.notes && s.notes.trim().length > 0);
}

export interface MismatchSummary {
  title: string;
  lines: { key: string; barcode: string; message: string }[];
}

/** İçerik uyuşmazlığı özeti — masaüstü `ShipmentMismatchSummary`: yalnız `warning`, en çok 6 çuval × 2 satır. */
export function mismatchSummary(map: Record<string, SackMismatchSignal[]> | undefined): MismatchSummary | null {
  if (!map) return null;
  const rows = Object.entries(map)
    .map(([sackId, signals]) => ({ sackId, warnings: (signals ?? []).filter((s) => s.severity === 'warning') }))
    .filter((r) => r.warnings.length > 0);
  if (rows.length === 0) return null;
  const total = rows.reduce((a, r) => a + r.warnings.length, 0);
  const lines = rows.slice(0, 6).flatMap((r) =>
    r.warnings.slice(0, 2).map((s) => ({
      key: `${r.sackId}-${s.rollId}-${s.kind}`,
      barcode: s.barcode ?? s.rollId.slice(0, 8),
      message: s.message,
    })),
  );
  return { title: `${rows.length} çuvalda ${total} top uygun olmayabilir`, lines };
}

/** Önizleme uyarısının tonu — "mükerrer" kırmızı, diğerleri sarı (masaüstü `warnTone`). */
export function previewWarnTone(text: string): 'danger' | 'warning' {
  return /mükerrer/iu.test(text) ? 'danger' : 'warning';
}

/**
 * Başarı sonrası dönüş: yığında parti adımı (`SevkParti`) varsa ona dönülür (liste
 * tazelenmiş olarak); okut-atla yolundan gelindiyse yığında yoktur → Paketleme'nin
 * altındaki ekrana (iki adım geri) dönülür.
 */
export function returnTarget(routeNames: readonly string[]): { kind: 'lots' } | { kind: 'pop'; count: number } {
  // "Tüm Çuvallar"dan açıldıysa listeye (bir adım) dönülür.
  if (routeNames[routeNames.length - 2] === 'SackSearch') return { kind: 'pop', count: 1 };
  return routeNames.includes('SevkParti') ? { kind: 'lots' } : { kind: 'pop', count: 2 };
}
