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
//   3. çuval notu (SACK_NOTES)              4. tartım (WEIGH) + bilinen olay/kind
//   5. alan değişiklikleri (changes)        6. "{Modül} {numara} {fiil}"
// =============================================================================

import { TABLE_LABELS, ENUM_LABELS, auditFieldLabel, auditValueText, formatAuditValue } from "@/lib/audit-labels";
import { lowerTr } from "@/lib/tr-case";
import type { AuditChange } from "@/types/systemLog";

/** Cümle parçası — `strong` kayıt numarası gibi göze çarpması gereken kısım. */
export interface SummarySegment {
  text: string;
  strong?: boolean;
}

/** Cümle kurmak için gereken asgari satır alanları (liste satırı ya da detay). */
export interface ActivitySummaryInput {
  action: string;
  tableName: string;
  recordLabel?: string | null;
  ozet?: Record<string, unknown> | null;
  changes?: AuditChange[] | null;
}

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

function formatKg(v: unknown): string | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} kg`;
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
  const o = input.ozet ?? {};
  const kind = str(o.kind);
  const event = str(o.event);

  // 1. Etiket basımı — top ya da çuval.
  if (input.tableName === "LABEL_PRINT_EVENT" || event === "LABEL_PRINTED") {
    const isSack = kind === "SACK" || (str(o.sackNo) !== null && str(o.barcode) === null);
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
  const keys = [
    "event", "kind", "barcode", "sackNo", "templateName", "language", "peripheralName",
    "delivered", "simulated", "weightKg", "source", "status", "reason", "moved", "rollCount",
  ];
  const out: Record<string, unknown> = {};
  const n = newData ?? {};
  for (const k of keys) if (n[k] !== null && n[k] !== undefined) out[k] = n[k];
  if (Object.prototype.hasOwnProperty.call(n, "notes")) out.notes = n.notes ?? null;
  if (oldData && typeof oldData === "object" && Object.prototype.hasOwnProperty.call(oldData, "notes")) {
    out.oldNotes = oldData.notes ?? null;
  }
  return out;
}
