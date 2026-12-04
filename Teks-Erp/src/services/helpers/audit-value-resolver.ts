// =============================================================================
// AUDIT DEĞER ÇÖZÜMLEME — "91cd4281-…" değil "1216-GRİ" (Faz B2 devamı)
// =============================================================================
// Alan-bazlı diff okunur hâle geldiğinde geriye ikinci bir okunmazlık kalıyor:
// DEĞERİN kendisi. `Hedef renk: 91cd4281-acfe-… → bb826d50-acdd-…` satırı,
// alan adı Türkçe olsa bile hiçbir şey anlatmaz.
//
// SEKTÖR KARŞILIĞI: SAP `CDPOS` ham anahtarı saklar (`VALUE_OLD`/`VALUE_NEW`),
// metne çevirmeyi GÖRÜNTÜLEME katmanı yapar — veri sözlüğündeki kontrol
// tablosundan okuyarak. Biz de aynısını yapıyoruz: yazma yolu ham kalır
// (ucuz, sabit, geçmişe dönük doğru), çözümleme OKUMA anında olur.
//
// ⚠️ NEDEN YAZMA ANINDA DEĞİL: adı log'a kopyalasaydık, renk sonradan yeniden
// adlandırıldığında geçmiş kayıt ESKİ adı gösterirdi — ki bu bazen istenir ama
// bizim sorumuz "hangi kayda geçildi" olduğu için kimlik doğru cevaptır. Ayrıca
// her audit satırını şişirirdi (3.013 kayıt/gün).
//
// ⚠️ FAIL-OPEN: kayıt silinmiş/çözülemiyorsa ham UUID kalır. Denetim ekranını
// bir lookup hatası yüzünden düşürmek, biraz ham veri göstermekten kötüdür.
// =============================================================================

import prisma from "../../lib/prisma";
import { Prisma } from "@prisma/client";
import type { FieldChange } from "./audit-diff.helper";

/** Alan adı → hangi tablonun kimliği + hangi kolon insana okunur ad. */
const FIELD_SOURCES: Record<string, { table: string; label: string }> = {
  // Renk
  colorId: { table: "colors", label: "name" },
  targetColorId: { table: "colors", label: "name" },
  plannedColorId: { table: "colors", label: "name" },
  // Kumaş / ürün
  itemId: { table: "items", label: "name" },
  // Müşteri / şube
  customerId: { table: "customers", label: "name" },
  branchId: { table: "customer_branches", label: "name" },
  customerBranchId: { table: "customer_branches", label: "name" },
  // Üretim
  stationId: { table: "stations", label: "name" },
  currentStationId: { table: "stations", label: "name" },
  entryStationId: { table: "stations", label: "name" },
  machineId: { table: "machines", label: "name" },
  createdMachineId: { table: "machines", label: "name" },
  qualityGradeId: { table: "quality_grades", label: "name" },
  routeId: { table: "routes", label: "name" },
  // Özellik
  propertyId: { table: "fabric_properties", label: "name" },
  fabricPropertyId: { table: "fabric_properties", label: "name" },
  valueId: { table: "fabric_property_values", label: "name" },
  defectTypeId: { table: "defect_types", label: "name" },
  returnReasonId: { table: "return_reasons", label: "name" },
  // Fason
  subcontractorId: { table: "subcontractors", label: "name" },
  // Belge/kayıt kimlikleri
  orderId: { table: "orders", label: "orderNumber" },
  workOrderId: { table: "work_orders", label: "workOrderNumber" },
  batchId: { table: "batches", label: "batchNumber" },
  rollId: { table: "rolls", label: "barcode" },
  parentRollId: { table: "rolls", label: "barcode" },
  // Tambur kesimi (2026-12-04, Aktivite): ana top, kalan parça, iptal edilen parça.
  parentOpenFabricId: { table: "rolls", label: "barcode" },
  remainingChildId: { table: "rolls", label: "barcode" },
  cancelledChildId: { table: "rolls", label: "barcode" },
  sackId: { table: "sacks", label: "sackNo" },
  targetSackId: { table: "sacks", label: "sackNo" },
  fromSackId: { table: "sacks", label: "sackNo" },
  shipmentId: { table: "shipments", label: "shipmentNo" },
  // Etiket / yazıcı (2026-12-03, Aktivite ayrıntısı)
  templateId: { table: "label_templates", label: "name" },
  variantId: { table: "label_template_variants", label: "name" },
  peripheralId: { table: "peripheral_devices", label: "name" },
  // Kişi
  userId: { table: "users", label: "fullName" },
  operatorId: { table: "users", label: "fullName" },
  assignedToId: { table: "users", label: "fullName" },
  printedById: { table: "users", label: "fullName" },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bekçi bu haritayı denetler (tablo/kolon gerçekten var mı). */
export const AUDIT_FIELD_SOURCES = FIELD_SOURCES;

export interface ResolvedChange extends FieldChange {
  /** Çözülebildiyse insana okunur karşılık; çözülemezse alan hiç doğmaz. */
  oldLabel?: string;
  newLabel?: string;
}

/**
 * Diff satırlarındaki UUID değerlerini ada çevirir — tablo başına TEK sorgu.
 *
 * Girdi birden çok log satırının diff'i olabilir (kayıt geçmişi listesi); hepsi
 * birlikte verilirse lookup'lar tek turda toplanır.
 */
export async function resolveChangeValues(
  changeSets: Array<FieldChange[] | null | undefined>,
): Promise<Map<string, string>> {
  const byTable = new Map<string, { label: string; ids: Set<string> }>();
  for (const set of changeSets) {
    if (!Array.isArray(set)) continue;
    for (const c of set) {
      const src = FIELD_SOURCES[c.field];
      if (!src) continue;
      for (const v of [c.old, c.new]) {
        if (typeof v !== "string" || !UUID_RE.test(v)) continue;
        const bucket = byTable.get(src.table) ?? { label: src.label, ids: new Set<string>() };
        bucket.ids.add(v);
        byTable.set(src.table, bucket);
      }
    }
  }

  const out = new Map<string, string>();
  for (const [table, { label, ids }] of byTable) {
    if (ids.size === 0) continue;
    try {
      // Tablo/kolon adları YUKARIDAKİ SABİT haritadan gelir — kullanıcı girdisi
      // değildir; değerler bind parametresidir.
      const rows = await prisma.$queryRaw<Array<{ id: string; label: string | null }>>(
        Prisma.sql`SELECT "id"::text AS id, ${Prisma.raw(`"${label}"`)}::text AS label
                   FROM ${Prisma.raw(`"${table}"`)}
                   WHERE "id" = ANY(${Array.from(ids)}::uuid[])`,
      );
      for (const r of rows) if (r.label) out.set(r.id, r.label);
    } catch {
      // Fail-open: bu tablo çözülemedi, ham UUID kalır.
    }
  }
  return out;
}

/** Tek diff dizisine çözülmüş etiketleri iliştirir. */
export function attachLabels(
  changes: unknown,
  labels: Map<string, string>,
): ResolvedChange[] | null {
  if (!Array.isArray(changes)) return null;
  return (changes as FieldChange[]).map((c) => {
    const out: ResolvedChange = { ...c };
    if (typeof c.old === "string" && labels.has(c.old)) out.oldLabel = labels.get(c.old);
    if (typeof c.new === "string" && labels.has(c.new)) out.newLabel = labels.get(c.new);
    return out;
  });
}

// =============================================================================
// KAYIT ETİKETİ — "f3a1…" değil "T031226H0028" (Aktivite okunurluk, 2026-12-03)
// =============================================================================
// Denetçi "hangi top / hangi çuval" sorusunu satırın `recordId`sinden değil,
// numarasından okur. Aynı ilke (okuma anında çözümleme, fail-open) burada da
// geçerli; tek fark anahtarın alan adı değil audit `tableName`i olması.
//
// ⚠️ YASAK LİSTE: finans, dokuma ve gizli tablolar (PIN, parola, oturum, ayar,
// numara serisi) haritaya GİRMEZ — çözülmüş ad ekrana sızmasın. Bekçi
// `test_aktivite_okunur` haritayla yasak listenin kesişiminin boş olduğunu ve
// haritadaki her tablo+kolonun gerçekten var olduğunu ölçer.
// Tablo/kolon adları YALNIZ bu sabit haritadan gelir; değerler bind parametresidir.
// =============================================================================

/** Ham SQL çalıştırıcısı — bekçi sorgu sayısını ölçmek için enjekte eder. */
export type SqlRunner = <T>(sql: Prisma.Sql) => Promise<T[]>;
const defaultRunner: SqlRunner = <T>(sql: Prisma.Sql) => prisma.$queryRaw<T[]>(sql);

export interface RecordSource {
  table: string;
  column: string;
  /** Kayıt bulundu ama kolon boşsa gösterilecek metin (yoksa etiket null). */
  nullLabel?: string;
}

const ROLL_SRC: RecordSource = { table: "rolls", column: "barcode", nullLabel: "barkodsuz top" };
const SACK_SRC: RecordSource = { table: "sacks", column: "sackNo" };
const byName = (table: string): RecordSource => ({ table, column: "name" });

/** Audit `tableName` → kaydın insana okunur numarası/adı. Join isteyenler (WORK_ORDER_STEP, ORDER_LINE, ROLL_ERROR) ikinci tur. */
export const AUDIT_RECORD_SOURCES: Readonly<Record<string, readonly RecordSource[]>> = {
  ROLL: [ROLL_SRC],
  LABEL_NATIVE_PRINT: [ROLL_SRC],
  ROLL_QTY_ADJUST: [ROLL_SRC],
  ROLL_MANUAL_OVERRIDE: [ROLL_SRC],
  // Baskı izi hem top hem çuval için yazılır → iki tabloya da bakılır.
  LABEL_PRINT_EVENT: [ROLL_SRC, SACK_SRC],
  SACK: [SACK_SRC],
  SHIPMENT: [{ table: "shipments", column: "shipmentNo" }],
  WORK_ORDER: [{ table: "work_orders", column: "workOrderNumber" }],
  TRAVELER_CARD: [{ table: "traveler_cards", column: "cardNumber" }],
  ORDER: [{ table: "orders", column: "orderNumber" }],
  // Parti numarası YALNIZ GÖSTERİMDİR (lookup/sıralama yasağı aramaya girmez).
  BATCH: [{ table: "batches", column: "batchNumber" }],
  SUBCONTRACTOR_DISPATCH: [{ table: "subcontractor_dispatches", column: "dispatchNo" }],
  SUBCONTRACTOR_RECEIPT: [{ table: "subcontractor_receipts", column: "receiptNo" }],
  STOCK_COUNT: [{ table: "stock_counts", column: "countNo" }],
  PRINTED_DOCUMENT: [{ table: "printed_documents", column: "documentNo" }],
  ROLL_RETURN: [{ table: "roll_returns", column: "returnNo" }],
  CUSTOMER: [byName("customers")],
  customers: [byName("customers")],
  CUSTOMER_BRANCH: [byName("customer_branches")],
  ITEM: [byName("items")],
  items: [byName("items")],
  COLOR: [byName("colors")],
  colors: [byName("colors")],
  STATION: [byName("stations")],
  MACHINE: [byName("machines")],
  ROUTE: [byName("routes")],
  QUALITY_GRADE: [byName("quality_grades")],
  DEFECT_TYPE: [byName("defect_types")],
  RETURN_REASON: [byName("return_reasons")],
  FABRIC_PROPERTY: [byName("fabric_properties")],
  SUBCONTRACTOR: [byName("subcontractors")],
  subcontractors: [byName("subcontractors")],
  SUBCONTRACTOR_CATEGORY: [byName("subcontractor_categories")],
  WAREHOUSE: [byName("warehouses")],
  LABEL_TEMPLATE: [byName("label_templates")],
  LABEL_TEMPLATE_VARIANT: [byName("label_template_variants")],
  PERIPHERAL_DEVICE: [byName("peripheral_devices")],
  packing_groups: [byName("packing_groups")],
  sack_tags: [byName("sack_tags")],
  users: [{ table: "users", column: "fullName" }],
  devices: [byName("devices")],
};

/**
 * Yasak liste — audit `tableName`i ya da fiziksel tablo adı (büyük harfe çevrilip)
 * bu desene uyuyorsa ad çözülmez. Finans · dokuma · gizli.
 * (`toUpperCase` ASCII tablo adları için; "tr" yerel ayarı YASAK — İ/ı tuzağı.)
 */
export const AUDIT_FORBIDDEN_TABLE_RE =
  /^(CHEQUE.*|PAYMENT.*|INVOICE.*|CARI_.*|CASH_.*|BANK_.*|EXCHANGE_RATE.*|RECONCILIATION_LETTER.*|PURCHASE_ORDER.*|ITEM_PRICE.*|GOODS_RECEIPT.*|WEAVING_ORDER.*|WARP_.*|YARN_.*|USER_QUICK_PIN.*|USER_PASSWORD.*|USER_CARD_TOKEN.*|TOTP_ENROLLMENTS?|USER_RECOVERY_CODES?|SESSIONS?|SYSTEM_SETTINGS?|NUMBER_?SERIES.*)$/;

export function isForbiddenAuditTable(name: string): boolean {
  return AUDIT_FORBIDDEN_TABLE_RE.test(name.toUpperCase());
}

/** Satır anahtarı — `resolveRecordLabels` sonucunda arama için. */
export function recordKey(tableName: string, recordId: string): string {
  return `${tableName}\u0000${recordId}`;
}

/**
 * Sayfadaki satırların kayıt etiketleri — FİZİKSEL TABLO BAŞINA TEK SORGU.
 * Çözülemeyen (harita dışı, yasak, UUID değil, silinmiş) satır sonuçta YOKTUR
 * → çağıran `recordLabel: null` yazar; UUID metin olarak etiket yerine geçmez.
 */
export async function resolveRecordLabels(
  rows: ReadonlyArray<{ tableName: string; recordId: string }>,
  run: SqlRunner = defaultRunner,
): Promise<Map<string, string>> {
  const buckets = new Map<string, { src: RecordSource; ids: Set<string> }>();
  for (const r of rows) {
    const srcs = AUDIT_RECORD_SOURCES[r.tableName];
    if (!srcs || isForbiddenAuditTable(r.tableName) || !UUID_RE.test(r.recordId)) continue;
    for (const src of srcs) {
      const k = `${src.table}.${src.column}`;
      const b = buckets.get(k) ?? { src, ids: new Set<string>() };
      b.ids.add(r.recordId.toLowerCase());
      buckets.set(k, b);
    }
  }

  const found = new Map<string, Map<string, string | null>>();
  for (const [k, { src, ids }] of buckets) {
    if (isForbiddenAuditTable(src.table)) continue;
    try {
      const res = await run<{ id: string; label: string | null }>(
        Prisma.sql`SELECT "id"::text AS id, ${Prisma.raw(`"${src.column}"`)}::text AS label
                   FROM ${Prisma.raw(`"${src.table}"`)}
                   WHERE "id" = ANY(${Array.from(ids)}::uuid[])`,
      );
      found.set(k, new Map(res.map((x) => [x.id, x.label])));
    } catch {
      // Fail-open: bu tablo çözülemedi, satırların etiketi null kalır.
    }
  }

  const out = new Map<string, string>();
  for (const r of rows) {
    const srcs = AUDIT_RECORD_SOURCES[r.tableName];
    if (!srcs) continue;
    const id = r.recordId.toLowerCase();
    for (const src of srcs) {
      const hit = found.get(`${src.table}.${src.column}`);
      if (!hit || !hit.has(id)) continue;
      const label = hit.get(id) ?? src.nullLabel ?? null;
      if (label) out.set(recordKey(r.tableName, r.recordId), label);
      break;
    }
  }
  return out;
}

/** Fiziksel tablo → o tabloyu gösteren audit `tableName`leri (aramanın ters haritası, tek kaynak). */
export function auditTableNamesFor(table: string): string[] {
  return Object.entries(AUDIT_RECORD_SOURCES)
    .filter(([, srcs]) => srcs.some((s) => s.table === table))
    .map(([tn]) => tn);
}

/** Numara araması — yalnız `@unique` kolonlarda TAM eşleşme (index'li). */
export const AUDIT_SEARCH_SOURCES: ReadonlyArray<{ tableName: string; table: string; column: string }> = [
  { tableName: "ROLL", table: "rolls", column: "barcode" },
  { tableName: "SACK", table: "sacks", column: "sackNo" },
  { tableName: "SHIPMENT", table: "shipments", column: "shipmentNo" },
  { tableName: "WORK_ORDER", table: "work_orders", column: "workOrderNumber" },
  { tableName: "TRAVELER_CARD", table: "traveler_cards", column: "cardNumber" },
  { tableName: "ORDER", table: "orders", column: "orderNumber" },
  { tableName: "SUBCONTRACTOR_DISPATCH", table: "subcontractor_dispatches", column: "dispatchNo" },
  { tableName: "SUBCONTRACTOR_RECEIPT", table: "subcontractor_receipts", column: "receiptNo" },
  { tableName: "STOCK_COUNT", table: "stock_counts", column: "countNo" },
];

export interface AuditSearchMatch {
  /** Kaydın ana audit tablosu (ROLL, SACK …); UUID aramasında null. */
  tableName: string | null;
  recordId: string;
  label: string | null;
  /** Bu kaydın satırlarını taşıyan TÜM audit tableName'leri; UUID aramasında null (tablo süzülmez). */
  tableNames: string[] | null;
}

/**
 * `q` → eşleşen kayıtlar. UUID ise doğrudan kimliktir; değilse numara olarak
 * yazıldığı hâliyle ve ASCII büyük harfle (barkodlar büyük harf) TEK UNION
 * sorgusunda aranır. Bulunamazsa boş dizi — çağıran sonucu BOŞ döndürür
 * (filtre sessizce düşmez).
 */
export async function searchAuditRecords(q: string, run: SqlRunner = defaultRunner): Promise<AuditSearchMatch[]> {
  const v = q.trim();
  if (!v) return [];
  if (UUID_RE.test(v)) {
    return [{ tableName: null, recordId: v.toLowerCase(), label: null, tableNames: null }];
  }
  const cands = Array.from(new Set([v, v.toUpperCase()]));
  const parts = AUDIT_SEARCH_SOURCES.map(
    (s) => Prisma.sql`SELECT ${s.tableName}::text AS "tableName", "id"::text AS id, ${Prisma.raw(`"${s.column}"`)}::text AS label
                      FROM ${Prisma.raw(`"${s.table}"`)}
                      WHERE ${Prisma.raw(`"${s.column}"`)} = ANY(${cands}::text[])`,
  );
  const rows = await run<{ tableName: string; id: string; label: string | null }>(
    Prisma.sql`${Prisma.join(parts, " UNION ALL ")} LIMIT 20`,
  );
  return rows.map((r) => {
    const src = AUDIT_SEARCH_SOURCES.find((s) => s.tableName === r.tableName);
    return {
      tableName: r.tableName,
      recordId: r.id,
      label: r.label,
      tableNames: src ? auditTableNamesFor(src.table) : [r.tableName],
    };
  });
}

/**
 * Ayrıntı ekranı: `oldData`/`newData` ÜST SEVİYE kimlik alanlarını ada çevirir
 * (`templateId`, `targetSackId`, `rollId` …). Anahtar UUID, değer ad.
 */
export async function resolveRefLabels(objects: unknown[]): Promise<Record<string, string>> {
  const pseudo: FieldChange[] = [];
  for (const o of objects) {
    if (!o || typeof o !== "object" || Array.isArray(o)) continue;
    for (const [field, value] of Object.entries(o as Record<string, unknown>)) {
      if (FIELD_SOURCES[field] && typeof value === "string" && UUID_RE.test(value)) {
        pseudo.push({ field, old: null, new: value } as FieldChange);
      }
    }
  }
  if (pseudo.length === 0) return {};
  const labels = await resolveChangeValues([pseudo]);
  return Object.fromEntries(labels);
}
