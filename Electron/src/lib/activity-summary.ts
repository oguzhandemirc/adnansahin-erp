// =============================================================================
// AKTİVİTE CÜMLESİ — audit satırı → denetçinin okuyacağı tek Türkçe cümle
// =============================================================================
// Ekranı kullanan fabrikadaki DENETÇİDİR, yazılımcı değil: cümlede UUID, tablo
// adı (LABEL_PRINT_EVENT), İngilizce alan adı (labelDirty) ya da "kaydını
// oluşturdu" gibi makine dili GÖRÜNMEZ. Kayıt numarası yoksa "kayıt" denir;
// kimlik yalnız `title` niteliğinde / teknik katta kalır.
//
// Kaynak: backend liste satırı (`recordLabel`, `ozet`, `changes`) — sözleşme
// `Teks-Erp/src/services/helpers/system-log-list.helper.ts` (SUMMARY_KEYS).
// Kural sırası (ilk tutan kazanır):
//   1. etiket basımı (LABEL_PRINT_EVENT)   2. yazıcıya gönderim (LABEL_NATIVE_PRINT)
//   3. çuval notu (SACK_NOTES)
//   3b. top içeriği: tambur kesimi, kesimi bitirme, kesim geri alma, çuvala
//       okutma/taşıma/çıkarma, top girişi, iş emrine alma, iptal/fire
//   3c. belge/iş: fason sevk ve kabul, sevkiyat oluşturma/sevk, iş emri adımı,
//       metraj düzeltme, basılı belge (refakat kartına iş emri no eklenir)
//   4. tartım (WEIGH) + bilinen olay/kind
//   5. alan değişiklikleri (changes)        6. "{Modül} {numara} {fiil}"
// İçerik (ürün/renk/metre/kalite) önce yükteki OLAY ANI nesnesinden
// (`labelContent`, `childRoll`), yoksa topun BUGÜNKÜ özetinden (`guncel`) gelir;
// ikincisi satırda "(güncel bilgi)" diye işaretlenir.
// =============================================================================

import { TABLE_LABELS, ENUM_LABELS, auditFieldLabel, auditValueText, formatAuditValue } from "@/lib/audit-labels";
import { lowerTr } from "@/lib/tr-case";
import type { AuditChange, AuditRecordContext, AuditRollBrief } from "@/types/systemLog";

/**
 * Cümle parçası — `strong` kayıt numarası gibi göze çarpması gereken kısım;
 * `muted` ikincil not ("güncel bilgi" işareti gibi).
 */
export interface SummarySegment {
  text: string;
  strong?: boolean;
  muted?: boolean;
}

/** Cümle kurmak için gereken asgari satır alanları (liste satırı ya da detay). */
export interface ActivitySummaryInput {
  action: string;
  tableName: string;
  recordLabel?: string | null;
  ozet?: Record<string, unknown> | null;
  changes?: AuditChange[] | null;
  /** Özetteki kimliklerin adları: `{ "<uuid>": "<ad/numara>" }` (sunucudan). */
  refLabels?: Record<string, string> | null;
  /** Yükte olay anı içeriği yoksa topun BUGÜNKÜ özeti (sunucudan, eski kayıt). */
  guncel?: AuditRollBrief | null;
  /** Satır bağlamı (iş emri no, fasoncu, sevkiyat sayıları) — sunucudan. */
  baglam?: AuditRecordContext | null;
}

/**
 * Liste özetinin anahtarları — backend `SUMMARY_KEYS` ile BİREBİR
 * (`Teks-Erp/src/services/helpers/system-log-list.helper.ts`).
 */
export const SUMMARY_KEYS: readonly string[] = [
  "event", "kind", "barcode", "sackNo", "templateName", "language", "peripheralName",
  "delivered", "simulated", "weightKg", "source", "status", "reason", "moved", "rollCount",
  "labelContent", "childRoll", "parentBarcode", "childBarcode", "cutLength", "lengthMeters",
  "parentRemainingQty", "remainingQty", "remainingAction", "remainingChildBarcode",
  "remainingChildQuality", "childQualityGrade", "qualityGrade", "cancelledChildBarcode",
  "restoredLen", "restoredQty", "restoredTo", "initialQty", "qtyIn", "mode",
  "itemId", "colorId", "sackId", "fromSackId", "workOrderId", "parentOpenFabricId",
  "remainingChildId", "cancelledChildId",
  "dispatchNo", "receiptNo", "totalQty", "subcontractorId", "customerId", "sackCount",
  "cancelled", "cancelReason", "rolledBackRollCount", "revertedRollCount", "undoTransfer",
  "currentQty", "diffQty", "docType", "documentNo", "version", "cardNumber",
  "movedRollCount", "reopenedRollCount", "isUrgent", "plateNumber",
];

/**
 * Cümleye ve "Ne değişti" listesine GİRMEYEN teknik alanlar — denetçi için
 * anlamsız; detayda "Teknik ayrıntılar" katında durur.
 */
export const TECHNICAL_FIELDS: ReadonlySet<string> = new Set([
  "labelDirty",
  "variantMatch",
  "variantId",
  "clientToken",
  "idempotentReplay",
  "requestId",
  "id",
  "createdAt",
  "updatedAt",
  "deletedAt",
  "version",
  "simulated",
  "target",
  "error",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Değer bir UUID mi? (ekrana metin olarak basılmaz) */
export function isUuid(v: unknown): boolean {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

/** Modül adı — bilinmeyen tablo adı HAM basılmaz. */
export function moduleName(tableName: string | null | undefined): string {
  return (tableName && TABLE_LABELS[tableName]) || "Kayıt";
}

const VERB: Record<string, string> = {
  CREATE: "oluşturuldu",
  UPDATE: "güncellendi",
  DELETE: "silindi",
};

/** İşlem filtresinde ve detayda gösterilen sade işlem adı. */
export const ACTION_NAMES: Record<string, string> = {
  CREATE: "Yeni kayıt",
  UPDATE: "Değişiklik",
  DELETE: "Silme",
};

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : typeof v === "number" ? String(v) : null;

const quote = (v: unknown): string => `'${str(v) ?? ""}'`;

/**
 * Bilinen olay/kind → kayıt numarasıyla kurulan cümle. Numara yoksa kayıt türü
 * adıyla ("bir top") kurulur. Listede olmayan ama ENUM_LABELS'te Türkçesi olan
 * değerler kural 4'ün genel koluna düşer.
 */
const KIND_SENTENCES: Record<string, (label: SummarySegment) => SummarySegment[]> = {
  SACK_SCAN: (l) => [l, { text: " topu çuvala okutuldu" }],
  SACK_DISTRIBUTE: (l) => [l, { text: " topu çuvala dağıtıldı" }],
  TAMBUR_CUT_FROM_OPEN_FABRIC: (l) => [l, { text: " topu tamburda açık kumaştan kesildi" }],
  TAMBUR_CUT_FROM_WAREHOUSE: (l) => [l, { text: " topu tamburda depo topundan kesildi" }],
  TAMBUR_MANUAL_PRODUCE: (l) => [l, { text: " topu tamburda elle üretildi" }],
  TAMBUR_UNDO_SINGLE: (l) => [l, { text: " topunun tambur kesimi geri alındı" }],
  TAMBUR_UNDO_FULL: (l) => [l, { text: " için tambur kesiminin tümü geri alındı" }],
  ORDER_LINK_ADDED: (l) => [l, { text: " iş emrine sipariş bağlandı" }],
  TARGET_COLOR_CHANGED: (l) => [l, { text: " iş emrinin hedef rengi değiştirildi" }],
  TARGET_WIDTH_CHANGED: (l) => [l, { text: " iş emrinin hedef eni değiştirildi" }],
  SACK_MOVE_BULK: (l) => [l, { text: " çuvalına toplu taşıma yapıldı" }],
  SACK_REMOVE_WITH_CONTENTS: (l) => [l, { text: " çuvalı içeriğiyle birlikte çıkarıldı" }],
  UNDO_DISPATCH: (l) => [l, { text: " sevki geri alındı (storno)" }],
  RELABEL: (l) => [l, { text: " yeniden etiketlendi" }],
  WAREHOUSE_CUT_FINALIZED: (l) => [l, { text: " depo kesimi tamamlandı" }],
};

/** Kayıt numarası parçası. Numara yoksa düz "kayıt türü" metni (UUID ASLA). */
function labelSegment(input: ActivitySummaryInput, fallback?: string): SummarySegment {
  const o = input.ozet ?? {};
  const label = str(input.recordLabel) ?? str(o.barcode) ?? str(o.sackNo);
  if (label && !isUuid(label)) return { text: label, strong: true };
  return { text: fallback ?? `${lowerTr(moduleName(input.tableName))} kaydı` };
}

function toNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

function formatKg(v: unknown): string | null {
  const n = toNumber(v);
  if (n === null) return null;
  return `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false })} kg`;
}

/** "85,5 m" — sayı değilse null. */
export function formatMeters(v: unknown): string | null {
  const n = toNumber(v);
  if (n === null) return null;
  return `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false })} m`;
}

/** Yükteki içerik nesnesi (labelContent / childRoll) — nesne değilse null. */
function asBrief(v: unknown): AuditRollBrief | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as AuditRollBrief) : null;
}

/** Özetteki kimliğin sunucunun çözdüğü adı; çözülmediyse null (UUID basılmaz). */
function refName(input: ActivitySummaryInput, id: unknown): string | null {
  if (typeof id !== "string" || !isUuid(id)) return null;
  return str(input.refLabels?.[id]) ?? null;
}

/**
 * Top içeriğinin kısa parçaları: "Kumaş · Renk · 85,5 m · 21,5 kg · 1.KALITE".
 * Kumaş adı yoksa kodu; boş parça yazılmaz.
 */
export function briefParts(
  b: Partial<AuditRollBrief> | null | undefined,
  opts: { meters?: unknown; quality?: unknown; kg?: unknown } = {},
): string[] {
  const parts: string[] = [];
  const item = str(b?.itemName) ?? str(b?.itemCode);
  if (item) parts.push(item);
  const color = str(b?.colorName);
  if (color) parts.push(color);
  const m = formatMeters(opts.meters !== undefined ? opts.meters : b?.lengthMeters);
  if (m) parts.push(m);
  const kg = formatKg(opts.kg !== undefined ? opts.kg : b?.weightKg);
  if (kg) parts.push(kg);
  const q = str(opts.quality !== undefined ? opts.quality : b?.qualityGrade);
  if (q) parts.push(q);
  return parts;
}

/** " · a · b" kuyruğu; boşsa hiç parça yok. */
function tail(parts: string[]): SummarySegment[] {
  return parts.length > 0 ? [{ text: ` · ${parts.join(" · ")}` }] : [];
}

/** Eski kayıtta içerik topun bugünkü bilgisinden geldiyse ikincil işaret. */
const CURRENT_MARK: SummarySegment = { text: " (güncel bilgi)", muted: true };

const CUT_VERB: Record<string, string> = {
  TAMBUR_CUT_FROM_OPEN_FABRIC: " topu tamburda açık kumaştan kesildi",
  TAMBUR_CUT_FROM_WAREHOUSE: " topu tamburda depo topundan kesildi",
  TAMBUR_CUT_RAW: " topu tamburda ham toptan kesildi",
};

/** Tambur kesimi: parça + içerik + kaynak top + kalan. */
function cutSentence(input: ActivitySummaryInput, kind: string): SummarySegment[] {
  const o = input.ozet ?? {};
  const child = asBrief(o.childRoll);
  const current = child ? null : (input.guncel ?? null);
  const src = child ?? current;
  const parts = briefParts(
    { itemName: src?.itemName, itemCode: src?.itemCode, colorName: src?.colorName },
    {
      meters: o.cutLength ?? o.lengthMeters ?? child?.lengthMeters,
      quality: child?.qualityGrade ?? o.childQualityGrade ?? o.qualityGrade ?? current?.qualityGrade,
      kg: null,
    },
  );
  const out: SummarySegment[] = [labelSegment(input, "bir top"), { text: CUT_VERB[kind] ?? " topu tamburda kesildi" }, ...tail(parts)];
  const parent = str(o.parentBarcode) ?? refName(input, o.parentOpenFabricId);
  const left = formatMeters(o.parentRemainingQty);
  if (parent) out.push({ text: " — kaynak " }, { text: parent, strong: true }, ...(left ? [{ text: `, kalan ${left}` }] : []));
  else if (left) out.push({ text: ` — kaynakta kalan ${left}` });
  if (current && (current.itemName || current.itemCode || current.colorName)) out.push(CURRENT_MARK);
  return out;
}

/** Kesimi bitirme: kalan metre ne oldu. */
function finalizeSentence(input: ActivitySummaryInput, action: string): SummarySegment[] {
  const o = input.ozet ?? {};
  const out: SummarySegment[] = [labelSegment(input, "bir top"), { text: " topunun kesimi bitirildi" }];
  const qty = toNumber(o.remainingQty);
  const m = formatMeters(o.remainingQty);
  if (qty === null || qty <= 0 || !m) return [...out, { text: " — kalan yok" }];
  if (action === "discard") return [...out, { text: ` — kalan ${m} atıldı (kayıt dışı)` }];
  const childBc = str(o.remainingChildBarcode) ?? refName(input, o.remainingChildId);
  const q = str(o.remainingChildQuality);
  if (childBc) {
    return [...out, { text: ` — kalan ${m} ` }, { text: childBc, strong: true }, { text: ` olarak ayrıldı${q ? ` (${q})` : ""}` }];
  }
  return [...out, { text: ` — kalan ${m} ayrı top olarak ayrıldı${q ? ` (${q})` : ""}` }];
}

/** Kesim geri alma kuyruğu: iptal edilen parça + geri dönen metre. */
function undoTail(input: ActivitySummaryInput): SummarySegment[] {
  const o = input.ozet ?? {};
  const childBc = str(o.cancelledChildBarcode) ?? refName(input, o.cancelledChildId);
  const m = formatMeters(o.restoredLen ?? o.restoredQty);
  const where = o.restoredTo === "VARIANCE" ? "kayıt düzeltmesine yazıldı" : "geri döndü";
  const out: SummarySegment[] = [];
  if (childBc) out.push({ text: " — " }, { text: childBc, strong: true }, { text: " parçası iptal edildi" });
  if (m) out.push({ text: `${childBc ? "," : " —"} ${m} ${where}` });
  return out;
}

/** Çuvala okutma / taşıma / çıkarma — hangi çuval + metre. */
function sackScanSentence(input: ActivitySummaryInput, kind: string): SummarySegment[] {
  const o = input.ozet ?? {};
  const to = refName(input, o.sackId);
  const from = refName(input, o.fromSackId);
  const out: SummarySegment[] = [labelSegment(input, "bir top"), { text: " topu " }];
  if (kind === "SACK_SCAN") {
    out.push(...(to ? [{ text: to, strong: true }, { text: " çuvalına okutuldu" }] : [{ text: "çuvala okutuldu" }]));
  } else if (kind === "SACK_MOVE") {
    if (from) out.push({ text: from, strong: true }, { text: " çuvalından " });
    out.push(...(to ? [{ text: to, strong: true }, { text: " çuvalına taşındı" }] : [{ text: "başka çuvala taşındı" }]));
  } else {
    out.push(...(from ? [{ text: from, strong: true }, { text: " çuvalından çıkarıldı" }] : [{ text: "çuvaldan çıkarıldı" }]));
  }
  const m = formatMeters(o.lengthMeters);
  if (m) out.push({ text: ` · ${m}` });
  return out;
}

/** "12 top" — sayı değilse null. */
function countText(v: unknown, unit: string): string | null {
  const n = toNumber(v);
  return n === null ? null : `${n.toLocaleString("tr-TR", { useGrouping: false })} ${unit}`;
}

const compact = (xs: Array<string | null | undefined>): string[] => xs.filter((x): x is string => !!x);

/** Fason sevk / fason kabul: hangi belge, hangi fasoncu, hangi iş emri, kaç top, kaç metre. */
function fasonSentence(input: ActivitySummaryInput, isReceipt: boolean): SummarySegment[] | null {
  const o = input.ozet ?? {};
  const b = input.baglam ?? null;
  const noun = isReceipt ? "Fason kabul " : "Fason sevk ";
  const label = labelSegment(input, isReceipt ? "kaydı" : "kaydı");
  const reason = str(o.cancelReason) ?? str(o.reason);
  const why = reason ? [{ text: ` — sebep: ${reason}` }] : [];
  if (o.cancelled === true) {
    const back = countText(o.rolledBackRollCount ?? o.revertedRollCount, "top");
    return [{ text: noun }, label, { text: " iptal edildi" }, ...(back ? [{ text: ` — ${back} geri alındı` }] : []), ...why];
  }
  if (!isReceipt && o.undoTransfer === true) return [{ text: noun }, label, { text: " aktarımı geri alındı" }, ...why];
  if (input.action !== "CREATE") return null;
  const sub = refName(input, o.subcontractorId) ?? str(b?.subcontractorName);
  const wo = refName(input, o.workOrderId) ?? str(b?.workOrderNo);
  const rolls = countText(o.rollCount ?? b?.rollCount, "top");
  const m = formatMeters(o.totalQty ?? b?.totalQty);
  const verb = isReceipt ? " kabul edildi" : " fasona gönderildi";
  const out: SummarySegment[] = [{ text: noun }, label, { text: verb }];
  if (sub) out.push({ text: " · " }, { text: sub });
  if (wo) out.push({ text: " · " }, { text: wo, strong: true });
  out.push(...tail(compact([rolls, m ? (isReceipt ? `${m} döndü` : m) : null])));
  return out;
}

/** Sevkiyat oluşturma / sevk: müşteri, çuval/top, BRÜT metre; bugünkü sayı işaretlenir. */
function shipmentSentence(input: ActivitySummaryInput): SummarySegment[] | null {
  const o = input.ozet ?? {};
  const b = input.baglam ?? null;
  const kind = str(o.kind);
  const isDispatch = kind === "DISPATCH";
  if (!isDispatch && !(input.action === "CREATE" && (kind === null || kind === "QUICK_FROM_ROLLS"))) return null;
  const out: SummarySegment[] = [{ text: "Sevkiyat " }, labelSegment(input, "kaydı"), { text: isDispatch ? " sevk edildi" : " oluşturuldu" }];
  const customer = refName(input, o.customerId) ?? str(b?.customerName);
  const now: string[] = [];
  const atEvent = compact([
    customer,
    countText(o.sackCount, "çuval"),
    countText(o.rollCount, "top"),
    formatMeters(o.totalQty),
  ]);
  out.push(...tail(atEvent));
  // Olay anı sayısı yoksa bugünkü hâl (eski kayıt) — işaretli.
  if (b?.guncel) {
    // Sıfır yazılmaz: iptal edilmiş/boşalmış sevkiyatın bugünkü "0 top"u olayı anlatmaz.
    const pos = (v: unknown) => ((toNumber(v) ?? 0) > 0 ? v : null);
    if (o.sackCount === undefined && o.rollCount === undefined) now.push(...compact([countText(pos(b.sackCount), "çuval"), countText(pos(b.rollCount), "top")]));
    if (o.totalQty === undefined) now.push(...compact([formatMeters(pos(b.totalQty))]));
  }
  if (now.length > 0) out.push(...tail(now), CURRENT_MARK);
  const plate = str(o.plateNumber);
  if (isDispatch && plate) out.push({ text: ` · plaka ${plate}` });
  return out;
}

/** İş emri adımı: hangi iş emri, hangi istasyon, ne oldu, kaç top. */
function stepSentence(input: ActivitySummaryInput): SummarySegment[] | null {
  const b = input.baglam ?? null;
  const wo = str(b?.workOrderNo);
  if (!wo) return null;
  const o = input.ozet ?? {};
  const station = str(b?.stationName);
  const head: SummarySegment[] = [{ text: wo, strong: true }, { text: ` iş emrinin ${station ? `${station} adımı` : "adımı"}` }];
  const status = str(o.status);
  const event = str(o.event);
  if (status === "COMPLETED_FROM_QC2") {
    const moved = countText(o.movedRollCount, "top");
    return [...head, { text: " tamamlandı" }, ...(moved ? [{ text: ` · ${moved} sonraki adıma geçti` }] : [])];
  }
  if (status === "REOPENED_FROM_COMPLETED") {
    const back = countText(o.reopenedRollCount, "top");
    return [...head, { text: " yeniden açıldı" }, ...(back ? [{ text: ` · ${back} geri alındı` }] : [])];
  }
  if (o.isUrgent === true) return [...head, { text: " acil işaretlendi" }];
  if (o.isUrgent === false) return [...head, { text: "nın acil işareti kaldırıldı" }];
  const rolls = countText(o.rollCount, "top");
  if (event && ENUM_LABELS[event]) return [...head, { text: `: ${lowerTr(ENUM_LABELS[event]!)}` }, ...(rolls ? [{ text: ` · ${rolls}` }] : [])];
  return [...head, { text: " güncellendi" }];
}

/** Metraj düzeltme: eski → yeni metre, fark, sebep. */
function qtyAdjustSentence(input: ActivitySummaryInput): SummarySegment[] {
  const o = input.ozet ?? {};
  const cur = toNumber(o.currentQty);
  const diff = toNumber(o.diffQty);
  const out: SummarySegment[] = [labelSegment(input, "bir top"), { text: " topunun metrajı düzeltildi" }];
  if (cur !== null && diff !== null) {
    const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
    out.push({ text: `: ${formatMeters(cur - diff)} → ${formatMeters(cur)} (${sign}${formatMeters(Math.abs(diff))})` });
  } else if (cur !== null) out.push({ text: `: ${formatMeters(cur)}` });
  const reason = str(o.reason);
  if (reason) out.push({ text: ` — sebep: ${reason}` });
  return out;
}

/** Basılı belge: türü + numarası + ne oldu (+ sürüm, sebep). */
function printedDocSentence(input: ActivitySummaryInput): SummarySegment[] {
  const o = input.ozet ?? {};
  const docType = str(o.docType);
  const typeName = (docType && ENUM_LABELS[docType]) || "Belge";
  const event = str(o.event);
  const version = toNumber(o.version);
  const out: SummarySegment[] = [{ text: `${typeName} ` }, labelSegment(input, "kaydı")];
  if (event === "REISSUE") out.push({ text: ` yeniden düzenlendi${version !== null ? ` (${version}. sürüm)` : ""}` });
  else if (event === "LAZY_RECONSTRUCT") out.push({ text: " belge kaydı sonradan kuruldu" });
  else out.push({ text: ` ${VERB[input.action] ?? "işlendi"}` });
  const reason = str(o.reason);
  if (reason) out.push({ text: ` — sebep: ${reason}` });
  return out;
}

/** Değişiklik değeri — etiket > biçimli değer; çözülmemiş UUID basılmaz (null). */
function changeValue(c: AuditChange, side: "old" | "new", tableName: string): string | null {
  const label = side === "old" ? c.oldLabel : c.newLabel;
  if (label) return label;
  const raw = side === "old" ? c.old : c.new;
  if (isUuid(raw)) return null;
  if (typeof raw === "string") {
    const s = formatAuditValue(raw, { tableName, field: c.field });
    return s.length > 40 ? `${s.slice(0, 40)}…` : s;
  }
  return auditValueText(raw);
}

/** Tek değişiklik satırının düz metni: "Durum: Depoda → Çuvalda". */
export function changeText(c: AuditChange, tableName: string): string {
  const name = auditFieldLabel(c.field);
  const oldV = changeValue(c, "old", tableName);
  const newV = changeValue(c, "new", tableName);
  if (oldV === null || newV === null) return `${name} değiştirildi`;
  return `${name}: ${oldV} → ${newV}`;
}

/** Denetçiye gösterilecek değişiklikler (teknik alanlar çıkarılmış). */
export function visibleChanges(changes: AuditChange[] | null | undefined): AuditChange[] {
  return (changes ?? []).filter((c) => !TECHNICAL_FIELDS.has(c.field));
}

/**
 * Detay "Ne değişti" listesi için: sunucunun çözemediği kimlikler `refLabels`
 * ile ada çevrilir; yine çözülemeyen kimlik "tanımsız kayıt" olur (UUID basılmaz).
 */
export function labelChanges(
  changes: AuditChange[] | null | undefined,
  refLabels: Record<string, string> | undefined,
): AuditChange[] {
  const fill = (raw: unknown, label: string | undefined): string | undefined => {
    if (label) return label;
    if (!isUuid(raw)) return undefined;
    return refLabels?.[raw as string] ?? "tanımsız kayıt";
  };
  return visibleChanges(changes).map((c) => {
    const oldLabel = fill(c.old, c.oldLabel);
    const newLabel = fill(c.new, c.newLabel);
    return {
      ...c,
      ...(oldLabel !== undefined ? { oldLabel } : {}),
      ...(newLabel !== undefined ? { newLabel } : {}),
    };
  });
}

/** Aktivite satırının cümlesi (parçalı — kayıt numarası kalın basılır). */
export function activitySummary(input: ActivitySummaryInput): SummarySegment[] {
  const base = activitySummaryCore(input);
  // Refakat kartı: kart no satırda; hangi iş emrinin kartı olduğu eklenir.
  // Kart numarası iş emri numarasıyla aynıysa (fabrikada öyle) tekrar yazılmaz.
  const cardWo = input.tableName === "TRAVELER_CARD" ? str(input.baglam?.workOrderNo) : null;
  const wo = cardWo && cardWo !== str(input.recordLabel) && cardWo !== str(input.ozet?.cardNumber) ? cardWo : null;
  return wo ? [...base, { text: " · " }, { text: wo, strong: true }] : base;
}

function activitySummaryCore(input: ActivitySummaryInput): SummarySegment[] {
  const o = input.ozet ?? {};
  const kind = str(o.kind);
  const event = str(o.event);

  // 1. Etiket basımı — top ya da çuval.
  if (input.tableName === "LABEL_PRINT_EVENT" || event === "LABEL_PRINTED") {
    const isSack = kind === "SACK" || (str(o.sackNo) !== null && str(o.barcode) === null);
    const content = asBrief(o.labelContent);
    // İçerik varsa satır içeriği söyler (şablon/yazıcı ayrıntıdadır): basıldığı
    // andaki içerik ya da — eski kayıtta — topun bugünkü bilgisi, işaretli.
    if (isSack && content) {
      const rc = toNumber(content.rollCount);
      const parts = [
        ...(rc !== null ? [`${rc} top`] : []),
        ...briefParts({ lengthMeters: content.lengthMeters, weightKg: content.weightKg }),
        ...(str(content.customerName) ? [str(content.customerName)!] : []),
      ];
      return [labelSegment(input, "bir çuval"), { text: " çuvalının etiketi basıldı" }, ...tail(parts)];
    }
    const rollBrief = isSack ? null : (content ?? input.guncel ?? null);
    const rollParts = briefParts(rollBrief, { kg: null });
    if (rollParts.length > 0) {
      return [
        labelSegment(input, "bir top"),
        { text: " barkodlu topun etiketi basıldı" },
        ...tail(rollParts),
        ...(content ? [] : [CURRENT_MARK]),
      ];
    }
    const out: SummarySegment[] = isSack
      ? [labelSegment(input, "bir çuval"), { text: " çuvalının etiketi basıldı" }]
      : [labelSegment(input, "bir top"), { text: " barkodlu topun etiketi basıldı" }];
    const template = str(o.templateName);
    const where = str(o.peripheralName) ?? str(o.language);
    if (template && where) out.push({ text: ` — ${template} (${where})` });
    else if (template || where) out.push({ text: ` — ${template ?? where}` });
    return out;
  }

  // 2. Yazıcıya doğrudan gönderim.
  if (input.tableName === "LABEL_NATIVE_PRINT") {
    const result = o.simulated === true ? "deneme baskısı" : o.delivered === true ? "teslim edildi" : "yazıcıya ulaşmadı";
    return [labelSegment(input, "bir top"), { text: ` topunun etiketi yazıcıya gönderildi (${result})` }];
  }

  // 3. Çuval notu — eski değer kayıtta YOKSA uydurulmaz.
  if (kind === "SACK_NOTES") {
    const sack = labelSegment(input, "bir çuval");
    const newNote = str(o.notes);
    const hasOld = Object.prototype.hasOwnProperty.call(o, "oldNotes");
    const oldNote = str(o.oldNotes);
    if (hasOld && oldNote) {
      if (!newNote) return [sack, { text: ` çuvalının ${quote(oldNote)} notu silindi` }];
      return [sack, { text: ` çuvalının notu değiştirildi: ${quote(oldNote)} → ${quote(newNote)}` }];
    }
    if (!newNote) return [sack, { text: " çuvalının notu silindi" }];
    if (hasOld) return [sack, { text: ` çuvalına not eklendi: ${quote(newNote)}` }];
    return [sack, { text: ` çuvalının notu ${quote(newNote)} olarak kaydedildi` }];
  }

  // 3b. Top içeriği soruları (2026-12-04): kesim, bitirme, geri alma, çuvala
  //     okutma, top girişi, iş emrine alma, iptal/fire — "hangi top, ne kadar".
  if (kind && CUT_VERB[kind]) return cutSentence(input, kind);
  const remainingAction = str(o.remainingAction);
  if (input.tableName === "ROLL" && remainingAction) return finalizeSentence(input, remainingAction);
  if (input.tableName === "ROLL" && (kind === "SACK_SCAN" || kind === "SACK_MOVE" || kind === "SACK_UNSCAN")) {
    return sackScanSentence(input, kind);
  }
  const undoKey = kind ?? event;
  if (undoKey === "TAMBUR_UNDO_SINGLE" || undoKey === "TAMBUR_UNDO_RESTORE") {
    return [labelSegment(input), { text: " topunun tambur kesimi geri alındı" }, ...undoTail(input)];
  }
  if (input.tableName === "ROLL" && !kind && !event) {
    const mode = str(o.mode);
    if (mode === "CANCEL" || mode === "SCRAP") {
      const reason = str(o.reason);
      return [
        labelSegment(input, "bir top"),
        { text: mode === "SCRAP" ? " topu fireye ayrıldı" : " topu iptal edildi" },
        ...(reason ? [{ text: ` — sebep: ${reason}` }] : []),
      ];
    }
    if (input.action === "CREATE" && o.initialQty !== undefined) {
      const parts = briefParts(
        { itemName: refName(input, o.itemId) ?? undefined, colorName: refName(input, o.colorId) ?? undefined },
        { meters: o.initialQty, kg: o.weightKg, quality: o.qualityGrade },
      );
      return [labelSegment(input, "bir top"), { text: " topu girildi" }, ...tail(parts)];
    }
    if (o.qtyIn !== undefined && o.workOrderId !== undefined) {
      const wo = refName(input, o.workOrderId);
      const m = formatMeters(o.qtyIn);
      return [
        labelSegment(input, "bir top"),
        { text: " topu " },
        ...(wo ? [{ text: wo, strong: true }, { text: " iş emrine alındı" }] : [{ text: "iş emrine alındı" }]),
        ...(m ? [{ text: ` · ${m}` }] : []),
      ];
    }
  }

  // 3c. Belge ve iş satırları (2026-12-04 kalanlar).
  if (input.tableName === "SUBCONTRACTOR_DISPATCH" || input.tableName === "SUBCONTRACTOR_RECEIPT") {
    const s = fasonSentence(input, input.tableName === "SUBCONTRACTOR_RECEIPT");
    if (s) return s;
  }
  if (input.tableName === "SHIPMENT") {
    const s = shipmentSentence(input);
    if (s) return s;
  }
  if (input.tableName === "WORK_ORDER_STEP") {
    const s = stepSentence(input);
    if (s) return s;
  }
  if (input.tableName === "ROLL_QTY_ADJUST") return qtyAdjustSentence(input);
  if (input.tableName === "PRINTED_DOCUMENT") return printedDocSentence(input);

  // 4. Tartım ve bilinen olaylar.
  if (kind === "WEIGH") {
    const kg = formatKg(o.weightKg);
    const source = str(o.source);
    const how = source === "SCALE" ? "kantardan" : source === "MANUAL" ? "elle girildi" : source === "SIMULATED" ? "deneme" : null;
    const tail = [kg ? `: ${kg}` : "", how ? ` (${how})` : ""].join("");
    return [labelSegment(input, "bir çuval"), { text: ` çuvalı tartıldı${tail}` }];
  }
  for (const key of [kind, event]) {
    if (!key) continue;
    const build = KIND_SENTENCES[key];
    if (build) return build(labelSegment(input));
    const name = ENUM_LABELS[key];
    // Türkçesi olmayan iç işaret (ör. "SACK") ham basılmaz → sonraki kurala düşer.
    if (name && key !== "SACK" && key !== "ROLL") return [{ text: `${name}: ` }, labelSegment(input)];
  }

  // 5. Alan değişiklikleri — ilk iki alan, fazlası "+N".
  const changes = visibleChanges(input.changes);
  if (changes.length > 0) {
    const shown = changes.slice(0, 2).map((c) => changeText(c, input.tableName)).join(", ");
    const rest = changes.length - 2;
    return [
      { text: `${moduleName(input.tableName)} ` },
      labelSegment(input, "kaydı"),
      { text: ` ${VERB[input.action] ?? "güncellendi"} — ${shown}${rest > 0 ? ` (+${rest} değişiklik)` : ""}` },
    ];
  }

  // 6. Genel: "{Modül} {numara} {fiil}".
  return [
    { text: `${moduleName(input.tableName)} ` },
    labelSegment(input, "kaydı"),
    { text: ` ${VERB[input.action] ?? "işlendi"}` },
  ];
}

/** Düz metin cümle (dışa aktarım, title). */
export function activitySummaryText(input: ActivitySummaryInput): string {
  return activitySummary(input)
    .map((s) => s.text)
    .join("");
}

/**
 * Detay kaydından liste özeti kurar (detay ucu `ozet` taşımaz; ham yük vardır).
 * Anahtar kümesi backend SUMMARY_KEYS ile aynı; `notes`/`oldNotes` kuralı da.
 */
export function summaryFromData(
  newData: Record<string, unknown> | null | undefined,
  oldData: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const n = newData ?? {};
  for (const k of SUMMARY_KEYS) if (n[k] !== null && n[k] !== undefined) out[k] = n[k];
  if (Object.prototype.hasOwnProperty.call(n, "notes")) out.notes = n.notes ?? null;
  if (oldData && typeof oldData === "object" && Object.prototype.hasOwnProperty.call(oldData, "notes")) {
    out.oldNotes = oldData.notes ?? null;
  }
  return out;
}
