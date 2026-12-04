import type { CursorPaginatedResponse } from "./api";

// DOMAIN = CUD audit (Activity Page'in beslendiği kanal)
// AUTH   = login_success / login_failed
// SYSTEM = backend startup / unhandled error
export type SystemLogCategory = "DOMAIN" | "AUTH" | "SYSTEM";

export type SystemLogDomainAction = "CREATE" | "UPDATE" | "DELETE";
export type SystemLogAuthAction = "LOGIN_SUCCESS" | "LOGIN_FAILED";
export type SystemLogSystemAction = "STARTUP" | "ERROR";

export type SystemLogAction =
  | SystemLogDomainAction
  | SystemLogAuthAction
  | SystemLogSystemAction
  | string;

export interface SystemLogUserOption {
  id: string;
  username: string;
  fullName: string;
}

export interface SystemLogListItem {
  id: string;
  category: SystemLogCategory;
  action: SystemLogAction;
  tableName: string;
  recordId: string;
  ipAddress: string | null;
  createdAt: string;
  user: SystemLogUserOption | null;
  /**
   * Etiketli değişiklikler (2026-12-03 sonrası genel listede de gelir; ham
   * `newData`/`oldData` listede yine SEÇİLMEZ).
   */
  changes?: AuditChange[] | null;
  deviceId?: string | null;
  /**
   * İŞLEM GRUPLAMA (2026-08-19) — aynı HTTP isteğinde yazılan tüm audit
   * satırları aynı id'yi taşır ("bu üç değişiklik aynı kaydetme tuşundan mı
   * çıktı?"). Genel listede DE gelir (küçük skaler).
   * ⚠️ İş/script kaynaklı satırlarda null; o hâlde gruplama sorgusu ATILMAZ
   * (null filtre yanlış davranır).
   */
  requestId?: string | null;
  /**
   * OKUNUR SATIR (backend f0df3dbe, 2026-12-03) — eski sunucuda gelmez.
   * `recordLabel`: barkod / çuval no / belge no / ad; bulunamazsa null.
   */
  recordLabel?: string | null;
  deviceName?: string | null;
  /** `newData`'dan sabit anahtar alt kümesi (yalnız dolu anahtarlar; `notes` null olabilir). */
  ozet?: Record<string, unknown> | null;
  /**
   * Kimliklerin adları: `{ "<uuid>": "<ad>" }`. Listede özetteki kimlikler
   * (2026-12-04), ayrıntıda yükün üst seviye kimlikleri.
   */
  refLabels?: Record<string, string>;
  /**
   * Topun BUGÜNKÜ özeti — yalnız yükünde olay anı içeriği OLMAYAN eski etiket
   * basımı / kesim satırlarında gelir (2026-12-04); arayüz "güncel bilgi" der.
   */
  guncel?: AuditRollBrief | null;
  /**
   * Satır bağlamı (2026-12-04): iş emri adımı / refakat kartı → iş emri no;
   * eski fason kabul → fasoncu + dönen top/metre; eski sevkiyat → müşteri +
   * çuval/top/brüt metre (`guncel: true` → bugünkü hâl).
   * Kaynak: `Teks-Erp/src/services/helpers/audit-record-context.helper.ts`.
   */
  baglam?: AuditRecordContext | null;
}

export interface AuditRecordContext {
  workOrderNo?: string;
  stationName?: string;
  subcontractorName?: string;
  customerName?: string;
  rollCount?: number;
  totalQty?: string;
  sackCount?: number;
  guncel?: boolean;
}

/**
 * Top/etiket içeriği özeti — audit yükünde `labelContent` (etiket basımı),
 * `childRoll` (kesilen parça) ve sunucunun `guncel` alanı bu şekildedir.
 * Kaynak: `Teks-Erp/src/services/helpers/audit-roll-brief.helper.ts`.
 */
export interface AuditRollBrief {
  barcode?: string;
  itemCode?: string;
  itemName?: string;
  colorName?: string;
  lengthMeters?: number;
  weightKg?: number;
  qualityGrade?: string;
  widthCm?: number;
  foldType?: string;
  workOrderNumber?: string;
  orderNumber?: string;
  customerName?: string;
  branchName?: string;
  rollCount?: number;
}

export interface SystemLogDetail extends SystemLogListItem {
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  updatedAt: string;
}

export type SystemLogSort = "newest" | "oldest";

/** `q` gönderilince yanıt kökünde gelir; yoksa sunucu eskidir. */
export interface SystemLogSearchResult {
  q: string;
  eslesen: Array<{ tableName: string | null; recordId: string; label: string | null }>;
}

export interface SystemLogListResponse extends CursorPaginatedResponse<SystemLogListItem> {
  arama?: SystemLogSearchResult;
}

export interface SystemLogDevice {
  deviceId: string;
  name: string;
  kind: string;
  isActive: boolean;
}

export interface SystemLogListParams {
  cursor?: string;
  limit?: number;
  userId?: string;
  tableName?: string;
  /** TEK KAYDIN geçmişi (Faz B1). `tableName` ile BİRLİKTE verilir. */
  recordId?: string;
  category?: string; // "DOMAIN" | "AUTH" | "SYSTEM" | "AUTH,SYSTEM"
  action?: SystemLogAction;
  dateFrom?: string;
  dateTo?: string;
  /** TEK İŞLEMİN tüm satırları. Geçersiz UUID backend'de boş sonuca çevrilir. */
  requestId?: string;
  /** Numara araması (barkod/çuval/sevkiyat/iş emri/sipariş…) ya da kayıt kimliği. */
  q?: string;
  /** Cihaz filtresi — `dateFrom` OLMADAN backend 400 verir. */
  deviceId?: string;
  sort?: SystemLogSort;
}

export interface SystemLogStats {
  activeCount: number;
  archiveCount: number;
  oldestLog: string | null;
  lastAutoArchiveAt: string | null;
}

export interface SystemLogArchiveResult {
  archived: number;
  cutoff: string;
}

/**
 * Alan-bazlı değişiklik satırı (Faz B2).
 *
 * `oldLabel`/`newLabel` SUNUCUDA çözülür (`audit-value-resolver`): UUID taşıyan
 * alanlarda insana okunur karşılık. Çözülemeyen değerde alan hiç gelmez —
 * istemci ham değere düşer.
 */
export interface AuditChange {
  field: string;
  old: unknown;
  new: unknown;
  oldLabel?: string;
  newLabel?: string;
}
