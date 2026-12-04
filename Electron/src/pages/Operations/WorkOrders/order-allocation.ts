import { formatNumber } from "@/lib/format";
import { isMeasuredUnit } from "@/lib/item-unit";
import { allocationFill, type AllocationFill } from "@/lib/allocation-fill";
import { parseCountedQty } from "@/pages/Operations/StockCounts/stockCountRules";
import type { LinkableOrderLine, OrderAllocationSummary, OrderLinkAllocationInput, WorkOrder } from "./types";
import type { PickedOrderLine } from "./OrderPickerDialog";

/**
 * İş emri metresini sipariş satırlarına PAYLAŞTIRMA — panel tarafının saf kuralları.
 *
 * Paylaştırma yalnız PLANDIR (bağın `allocatedQty`si); tavan ve özet SUNUCUDA hesaplanır
 * (backend `order-link-allocation.helper`). İstemci yalnız diyalogda yazarken ÖNİZLEME
 * hesaplar; kaydın sonucu sunucunun `allocation` yanıtıdır, ekrandaki özet her zaman
 * detaydaki `wo.allocation`dan okunur.
 */

export const ALLOCATION_OVER_BASIS = "ALLOCATION_OVER_BASIS";

/** İptal/devredilmiş iş emrinde paylaştırma değişmez (backend 409 `WO_PLAN_FROZEN`). */
const FROZEN_STATUSES = new Set(["CANCELLED", "SUPERSEDED"]);

/**
 * Sunucudan gelen miktar → sayı. `allocatedQty` Decimal olduğu için METİN gelir
 * ("800.000" — nokta ondalık, binlik yok); `Number` bunu doğru okur. Bozuk/boş → 0.
 * ⚠️ Kullanıcı metni için KULLANMA (virgül ondalık) — onun yolu `parseAllocationInput`.
 */
export function qtyFromServer(v: number | string | null | undefined): number {
  if (v == null || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Sunucu miktarı → giriş kutusu metni (virgül ondalık, binlik yok; 0 → boş). */
export function qtyToInputText(v: number | string | null | undefined): string {
  const n = qtyFromServer(v);
  return n > 0 ? formatNumber(n, 3) : "";
}

/**
 * Kullanıcı metni → metre. Boş = paylaştırma yok (0). Virgül ondalıktır; binlik
 * ayracı gibi duran girdi tahmin edilmez, REDDEDİLİR (`null`) — sayım alanıyla aynı kural.
 */
export function parseAllocationInput(text: string): number | null {
  if (text.trim() === "") return 0;
  const p = parseCountedQty(text);
  return p ? p.value : null;
}

/** Metre metni (binlik yok, 1 ondalığa kadar). */
export const fmtM = (n: number): string => formatNumber(n, 1);

export const WO_ALLOCATION_TITLE = "Siparişlere paylaştırılan / iş emri metresi (giren, top yoksa hedef) (m)";

/** Birden çok siparişe bağlı, hiçbirine metre yazılmamış iş emrinin liste hücresi. */
export const UNALLOCATED_TEXT = "paylaştırılmadı";

/** Tek siparişte sunucunun kendiliğinden saydığı payın özet şeridindeki eki. */
export const IMPLICIT_NOTE = "tek sipariş — kendiliğinden";

/**
 * Tek siparişe bağlı, elle metre yazılmamış iş emrinin ÖRTÜK payı (sunucu `allocation.implicit`;
 * tavanın tamamı, saklanmaz). Koşul tutmazsa ya da eski sunucuysa null.
 */
export function implicitAllocationOf(
  wo: Pick<WorkOrder, "allocation" | "orderLinks">,
): { orderLineId: string; qty: number } | null {
  const a = wo.allocation;
  const links = wo.orderLinks ?? [];
  if (!a?.implicit || links.length !== 1) return null;
  return { orderLineId: links[0]!.orderLineId, qty: a.allocated };
}

export interface WoOrderedParts {
  /** Gönderilen (BRÜT sevk) metre — sol sayı. Çok eski sunucuda bilinmez → null. */
  shipped: number | null;
  /** İstenen metre — sağ sayı (yalnız metre birimli aktif kalemler). */
  requested: number;
  /** Kalan (kalem başına açık, aşım 0) — baloncuk. Çok eski sunucuda null. */
  open: number | null;
  /** Metre dışı (kg/adet) bağlı kalem sayısı — sayılara katılmaz, ayrıca işaretlenir. */
  unmeasured: number;
}

/**
 * İş emri listesi "Sipariş" hücresi (2026-12-04 kullanıcı kararı): "gönderilen / istenen m",
 * kalan yalnız baloncukta. Üç sayı da sunucudan (`orderedShippedMeters` · `orderedMeasuredMeters`
 * · `orderedOpenMeters`); istemci toplamaz. Gönderilen gelmeyen sunucuda istenen − açık'tan
 * türer (fazla sevk görünmez). `orderedOpenMeters` de yoksa yalnız istenen (`orderedMeters`).
 * Bağsız → null ("—").
 */
export function woOrderedParts(
  wo: Pick<WorkOrder, "orderedMeters" | "orderedOpenMeters" | "orderedShippedMeters" | "orderedMeasuredMeters" | "orderedUnmeasuredLines">,
): WoOrderedParts | null {
  if (wo.orderedOpenMeters == null) {
    const m = wo.orderedMeters ?? 0;
    return m > 0 ? { shipped: null, requested: m, open: null, unmeasured: 0 } : null;
  }
  const requested = wo.orderedMeasuredMeters ?? 0;
  const unmeasured = wo.orderedUnmeasuredLines ?? 0;
  if (!(requested > 0) && unmeasured === 0) return null;
  const open = wo.orderedOpenMeters;
  const shipped = wo.orderedShippedMeters ?? Math.max(0, requested - open);
  return { shipped, requested, open, unmeasured };
}

/** Hücre tam metre yazar; yarım metrenin altı "yok" sayılır (ekranda 0 görünecek fark durum değiştirmez). */
const ORDERED_EPS = 0.5;
const fmtWhole = (n: number): string => formatNumber(n, 0);

/** "Sipariş" hücresinin baloncuğu — kalan; fazla ya da tam gönderimde onu söyler. Hesaplanamıyorsa null. */
export function woOrderedHint(p: WoOrderedParts): string | null {
  if (p.open == null || p.shipped == null || !(p.requested > 0)) return null;
  if (p.open >= ORDERED_EPS) return `Kalan: ${fmtWhole(p.open)} m`;
  const over = p.shipped - p.requested;
  if (over >= ORDERED_EPS) return `Kalan yok · ${fmtWhole(over)} m fazla gönderildi`;
  return "Tamamı gönderildi";
}

/**
 * Gönderilen sayısının tonu (`ALLOCATION_FILL_CLASS` ile): hiç gitmedi soluk, kalan varken düz,
 * tamamı yeşil, fazlası amber. Karar KALAN'dan verilir (toplamdan değil): bir kalem fazla, öteki
 * eksik gittiyse toplam tutsa da kalan vardır → düz.
 */
export function woOrderedFill(p: WoOrderedParts): AllocationFill {
  if (p.shipped == null || p.open == null || !(p.requested > 0)) return "open";
  if (p.shipped < ORDERED_EPS) return "empty";
  if (p.open >= ORDERED_EPS) return "partial";
  return p.shipped - p.requested >= ORDERED_EPS ? "over" : "full";
}

/** Metre dışı kalem işaretinin baloncuğu. */
export const unmeasuredNote = (n: number): string =>
  `${n} kalem metre dışı (kg ya da adet); bu sayılara katılmadı.`;

/**
 * Liste "Paylaştırılan" hücresi — "300 / 477". İki sayı SUNUCUDAN (liste satırının
 * `allocation`ı = detaydaki özet). Tavan yoksa payda "—". Paylaştırması olmayan stok
 * iş emri ve eski sunucu (alan yok) → null ("—").
 */
export function woAllocationParts(
  wo: Pick<WorkOrder, "type" | "allocation" | "orderLinks">,
): { text: string; fill: AllocationFill; unallocated?: true } | null {
  const a = wo.allocation;
  if (!a) return null;
  if (!(a.allocated > 0) && wo.type !== "ORDER_PRODUCTION") return null;
  // Birden çok siparişe bağlı ve hiçbirine metre yazılmamış: tahmin yok, "0 / 352" yerine sönük cümle.
  // (Tek siparişte sunucu tavanın tamamını kendiliğinden sayar — `implicit`.)
  if (!(a.allocated > 0) && (wo.orderLinks?.length ?? 0) > 1) {
    return { text: UNALLOCATED_TEXT, fill: "empty", unallocated: true };
  }
  return {
    text: `${fmtM(a.allocated)} / ${a.basis == null ? "—" : fmtM(a.basis)}`,
    fill: allocationFill(a.allocated, a.basis),
  };
}

export interface AllocationLineNote {
  tone: "danger" | "warn" | "muted";
  text: string;
}

/**
 * Satırdaki metre kutusunun ALTINDA görünen tek cümle (`null` = basma). Öncelik:
 *  1. Geçersiz biçim (ör. "1.500" — TR binlik mi, 1,5 mi belirsiz → REDDEDİLİR) → nedeni + doğru yazım.
 *  2. Siparişin AÇIK metresini aşan değer → engellemeyen uyarı (paylaştırma yalnız plandır;
 *     sunucu da reddetmez, yanıtta uyarı döner).
 *  3. Noktalı ama kabul edilen girdi ("12.5") → okunan değerin yankısı ("12,5 m olarak okundu").
 */
export function allocationLineNote(text: string, openQty: number | null | undefined): AllocationLineNote | null {
  const v = parseAllocationInput(text);
  if (v === null) {
    return { tone: "danger", text: "Binlik ayracı kullanmayın: 1500 ya da 1500,5 yazın (virgül ondalıktır)." };
  }
  if (v <= 0) return null;
  if (openQty != null && v > openQty + 0.0005) {
    return { tone: "warn", text: `Siparişin açık miktarı ${fmtM(openQty)} m; ${fmtM(v)} m yazdınız.` };
  }
  if (text.includes(".")) return { tone: "muted", text: `${fmtM(v)} m olarak okundu.` };
  return null;
}

/** Tavan yokken özet şeridinin tek satırı (yanıltıcı "tavan" gösterilmez). */
export const NO_BASIS_TEXT = {
  /** Yeni iş emri, hedef metre alanı açık ama boş. */
  createTargetEmpty: "Hedef metre girilmedi — toplam sınırı yok.",
  /** Yeni iş emri, hedef metre alanı fabrikada kapalı. */
  createTargetOff: "Toplam sınırı yok — iş emrine top girince giren metre sınır olur.",
  /** Var olan iş emri: top yok ve hedef metre yok. */
  existing: "Hedef metre girilmedi ve iş emrine top girmedi — toplam sınırı yok.",
} as const;

/** Tavan türünün kısa etiketi: INPUT "Giren" · TARGET "Hedef" · NONE (tavan yok) null. */
export function basisLabel(kind: OrderAllocationSummary["basisKind"] | undefined): string | null {
  if (kind === "INPUT") return "Giren";
  if (kind === "TARGET") return "Hedef";
  return null;
}

export interface AllocationPreview {
  basisLabel: string | null;
  basis: number | null;
  allocated: number;
  remaining: number | null;
  over: boolean;
}

/**
 * Yazarken önizleme: `kept` = formda OLMAYAN (değişmeyecek) bağların toplamı,
 * `entered` = formdaki değerler. Tavan sunucudan (`summary`), toplam burada.
 */
export function previewAllocation(
  summary: OrderAllocationSummary | null | undefined,
  kept: number,
  entered: readonly number[],
): AllocationPreview {
  const allocated = round3(entered.reduce((s, n) => s + n, kept));
  const basis = summary && summary.basisKind !== "NONE" ? summary.basis : null;
  const remaining = basis == null ? null : round3(basis - allocated);
  return {
    basisLabel: basis == null ? null : basisLabel(summary?.basisKind),
    basis,
    allocated,
    remaining,
    over: remaining != null && remaining < 0,
  };
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * "Sipariş Bağla": seçili + metre girilmiş satırlar → `allocations` gövdesi. Boş/0
 * gönderilmez (yeni bağ zaten 0 doğar); metre dışı satır atlanır; geçersiz biçim
 * `invalid`e düşer (Bağla kapalı).
 */
export function buildLinkAllocations(
  lines: readonly LinkableOrderLine[],
  selected: ReadonlySet<string>,
  qty: Readonly<Record<string, string>>,
): { allocations: OrderLinkAllocationInput[]; entered: number[]; invalid: boolean } {
  const allocations: OrderLinkAllocationInput[] = [];
  const entered: number[] = [];
  let invalid = false;
  for (const l of lines) {
    if (!selected.has(l.id) || !l.measured) continue;
    const v = parseAllocationInput(qty[l.id] ?? "");
    if (v === null) invalid = true;
    else if (v > 0) {
      allocations.push({ orderLineId: l.id, allocatedQty: v });
      entered.push(v);
    }
  }
  return { allocations, entered, invalid };
}

/** "Tamamı" kısayolunun yazacağı metin: siparişin AÇIĞI (istenen − sevk); açık yoksa/ölçülmüyorsa boş (kısayol gizli). */
export function fullQtyText(line: Pick<LinkableOrderLine, "openQty" | "measured">): string {
  if (!line.measured || line.openQty == null) return "";
  return qtyToInputText(line.openQty);
}

/**
 * YENİ iş emri formunda seçilen kalem → "Sipariş Bağla" tablosunun satırı (aynı tabloyu
 * yeniden kullanmak için). Ölçülüyor mu = picker'ın `openQty`si null değil (KG/ADET null).
 */
export function pickedToLinkable(l: PickedOrderLine): LinkableOrderLine {
  return {
    id: l.lineId,
    orderId: l.orderId,
    orderNumber: l.orderNumber,
    customerName: l.customerName,
    itemId: l.itemId,
    itemName: l.itemName,
    colorId: l.colorId,
    colorName: l.itemColorName,
    width: l.width,
    quantity: Number(l.quantity),
    shippedQty: l.openQty == null ? 0 : Math.max(0, Number(l.quantity) - Number(l.openQty)),
    openQty: l.openQty == null ? null : Number(l.openQty),
    measured: l.openQty != null,
    deadline: l.orderDeadline,
    warnings: [],
  };
}

/**
 * YENİ iş emrinde tavan: henüz top yok → hedef metre (sunucu kuralının aynısı; kayıtta
 * sunucu yeniden ölçer). Hedef boş/0 → tavan yok.
 */
export function createBasisSummary(targetQuantity: number | string | null | undefined): OrderAllocationSummary {
  const n = targetQuantity == null || targetQuantity === "" ? 0 : Number(targetQuantity);
  return Number.isFinite(n) && n > 0
    ? { basis: n, basisKind: "TARGET", allocated: 0, remaining: n }
    : { basis: null, basisKind: "NONE", allocated: 0, remaining: null };
}

/** Paylaştırma isteğinin sunucu reddi mi (`details.code`) — formda satır içi gösterilir. */
export function isAllocationRejection(err: unknown): boolean {
  const code = (err as ApiErrorShape | null)?.response?.data?.details?.code;
  return code === ALLOCATION_OVER_BASIS || code === "ALLOCATION_UNIT_NOT_MEASURED";
}

/** "Paylaştır" düğmesi: açık bağ var · iptal/devredilmiş değil · `workorder:write`. */
export function canShowAllocate(
  wo: Pick<WorkOrder, "status" | "orderLinks"> | null | undefined,
  hasPermission: (perm: string) => boolean,
): boolean {
  if (!wo) return false;
  if ((wo.orderLinks?.length ?? 0) === 0) return false;
  if (FROZEN_STATUSES.has(wo.status)) return false;
  return hasPermission("workorder:write");
}

/** Metre paylaştırılabilir satır mı (MT; KG/ADET'e metre yazılamaz — backend 400). */
export const isAllocatableUnit = (unit: string | null | undefined): boolean => isMeasuredUnit(unit);

interface ApiErrorShape {
  response?: {
    status?: number;
    data?: {
      message?: string;
      details?: {
        code?: string;
        basis?: number;
        basisKind?: OrderAllocationSummary["basisKind"];
        allocated?: number;
      };
    };
  };
  message?: string;
}

/**
 * Paylaştırma isteğinin hatası → diyalogda basılacak Türkçe cümle. Kod `details.code`tan
 * okunur (`body.code` YOK). `requestSum` = bu istekte gönderilen metrelerin toplamı:
 * "kalan" = bu istek İÇİN kalan pay (tavan − diğer bağların toplamı).
 */
export function allocationErrorText(err: unknown, requestSum: number): string {
  const e = err as ApiErrorShape | null;
  const status = e?.response?.status;
  const body = e?.response?.data;
  const d = body?.details;
  if (d?.code === ALLOCATION_OVER_BASIS && typeof d.basis === "number" && typeof d.allocated === "number") {
    const room = Math.max(0, round3(d.basis - d.allocated + requestSum));
    const what = d.basisKind === "TARGET" ? "iş emrinin hedef metresini" : "iş emrine giren metreyi";
    return `Paylaştırılan toplam, ${what} aşıyor (kalan ${fmtM(room)} m).`;
  }
  const msg = body?.message?.trim() || (status ? "" : "Sunucuya ulaşılamıyor.") || "Kaydedilemedi.";
  if (status === 409 && !/yenile|tekrar dene/i.test(msg)) return `${msg} Ekranı yenileyip tekrar deneyin.`;
  return msg;
}
