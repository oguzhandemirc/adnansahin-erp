// =============================================================================
// YANLIŞ SİPARİŞE SAYILMIŞ SEVK TAHSİSİ — ADAY KÜMESİ (TEK KAYNAK, 2026-12-03)
// =============================================================================
// Soru: "Bu ETKİN tahsis (DISPATCHED sevkiyatta) doğru sipariş kalemine mi yazılmış?"
// Cevabın tek ölçütü malın KENDİSİDİR: çuvaldaki, tahsisin şu anki kalemine spec
// tutan topların iş emirleri hangi sipariş kalemlerine AKTİF bağlıysa (bağ koparılmamış),
// o kalemler — iptalsiz, sipariş iptalsiz, AYNI müşteri + şube, kumaş eşit, renk KESİN
// eşit, en toleransla — ADAY KÜMESİDİR.
//   • küme boş            → hüküm yok (İE'siz mal / bağ yok) — satır DÖNMEZ
//   • şu anki kalem içinde → doğru yazılmış — satır DÖNMEZ
//   • aksi                 → yanlış yazılmış; tek aday = öneri, çok aday = seçim gerekli
// Topun İE'si üç yoldan (üretildiği adım · durduğu adım · parti) — `whereRollsOfWorkOrders`
// ile AYNI tanım. Şube kuralı `assertOrdersBelong` ile aynı (biri NULL ise serbest).
// Liste ucu ve düzeltme ucunun tx içi doğrulaması BU sorguyu paylaşır (id kipi).
// Ham SQL `"clearedAt" IS NULL` taşır (test_sack_allocation_cleared §4d).
// Hız: CTE'ler MATERIALIZED ve agg base'e geri self-join yapmaz (tahsis künyesi roll_wo'da
// taşınır) — prova verisinde liste ~270 ms → ~46 ms, çıktı birebir (2026-12-03 ölçümü).
// =============================================================================
import { Prisma } from "@prisma/client";

export interface MisallocationRawRow {
  allocId: string;
  sackId: string;
  sackNo: string | null;
  qty: Prisma.Decimal;
  shipmentId: string;
  shipmentNo: string;
  ts: Date;
  customerId: string;
  customerName: string;
  curLineId: string;
  curOrderId: string;
  curOrderNumber: string;
  itemName: string;
  colorName: string | null;
  width: Prisma.Decimal | null;
  /** Aday kalemler (sıralı); küme boşsa NULL. */
  candIds: string[] | null;
  /** Şu anki kalem aday kümesinde mi (küme boşsa NULL). */
  curIn: boolean | null;
}

export type MisallocationQuery =
  | { mode: "list"; customerId?: string; cursor?: { ts: Date; id: string }; limit: number }
  | { mode: "ids"; allocationIds: string[] };

/**
 * Aday kümesini tahsis başına hesaplar. `list` kipi yalnız YANLIŞ yazılmış satırları
 * döner (küme dolu + şu anki kalem dışarıda), `ids` kipi verilen ETKİN + DISPATCHED
 * tahsislerin hepsini döner (küme boş olsa bile) — çağıran hükmü kendisi verir.
 */
export async function loadMisallocationRows(
  db: Prisma.TransactionClient,
  q: MisallocationQuery,
  enToleransCm: number,
): Promise<MisallocationRawRow[]> {
  const tol = new Prisma.Decimal(enToleransCm > 0 ? enToleransCm : 0);
  const filterSql =
    q.mode === "ids"
      ? Prisma.sql`AND a.id = ANY(${q.allocationIds}::uuid[])`
      : Prisma.sql`${q.customerId ? Prisma.sql`AND sh."customerId" = ${q.customerId}::uuid` : Prisma.empty}
          ${q.cursor ? Prisma.sql`AND (COALESCE(sh."dispatchedAt", sh."createdAt"), a.id) < (${q.cursor.ts}::timestamptz, ${q.cursor.id}::uuid)` : Prisma.empty}`;
  const tailSql =
    q.mode === "ids"
      ? Prisma.sql`ORDER BY b.alloc_id`
      : Prisma.sql`WHERE g.cur_in = false ORDER BY b.ts DESC, b.alloc_id DESC LIMIT ${q.limit}`;
  const join = q.mode === "ids" ? Prisma.sql`LEFT JOIN` : Prisma.sql`JOIN`;

  return db.$queryRaw<MisallocationRawRow[]>`
    WITH base AS MATERIALIZED (
      SELECT a.id AS alloc_id, a."sackId" AS sack_id, COALESCE(a."sackNo", s."sackNo") AS sack_no, a.qty,
             a."orderLineId" AS cur_line_id, sh.id AS shipment_id, sh."shipmentNo" AS shipment_no,
             COALESCE(sh."dispatchedAt", sh."createdAt") AS ts, sh."customerId" AS customer_id,
             sh."branchId" AS branch_id, cl."itemId" AS cur_item, cl."colorId" AS cur_color,
             cl.width AS cur_width, cl."orderId" AS cur_order_id
      FROM sack_allocations a
      JOIN sacks s ON s.id = a."sackId"
      JOIN shipments sh ON sh.id = s."shipmentId" AND sh.status = 'DISPATCHED'::"ShipmentStatus"
      -- aktif-kalem-muaf: KAYNAK kalem GEÇMİŞtir — tahsisin ŞU AN yazıldığı kalem. Kısmen sevkli kalem
      -- "kalanı iptal" edilebilir, sevkli metre ve tahsisi yerinde kalır; o tahsis yanlış yazılmışsa
      -- da listelenmeli ve taşınabilmeli (süzülse ids kipi satır döndürmez → ALLOCATION_STALE).
      -- HEDEF kalemler (agg) iptali dışlar. [bekçi: test_shipment_allocation_correction §11]
      JOIN order_lines cl ON cl.id = a."orderLineId"
      WHERE a."clearedAt" IS NULL ${filterSql}
    ),
    roll_wo AS MATERIALIZED (
      SELECT DISTINCT b.alloc_id, b.cur_line_id, b.customer_id, b.branch_id, b.cur_item, b.cur_color,
             b.cur_width, v.wo_id
      FROM base b
      JOIN rolls r ON r."sackId" = b.sack_id
      CROSS JOIN LATERAL (
        SELECT ps."workOrderId" FROM work_order_steps ps WHERE ps.id = r."producedInStepId"
        UNION SELECT cs."workOrderId" FROM work_order_steps cs WHERE cs.id = r."currentStepId"
        UNION SELECT bt."workOrderId" FROM batches bt WHERE bt.id = r."batchId"
      ) v(wo_id)
      WHERE r."itemId" = b.cur_item
        AND (r."colorId" IS NULL OR b.cur_color IS NULL OR r."colorId" = b.cur_color)
        AND (r.width IS NULL OR b.cur_width IS NULL OR abs(r.width - b.cur_width) <= ${tol})
    ),
    agg AS MATERIALIZED (
      SELECT rw.alloc_id, array_agg(DISTINCT l.id ORDER BY l.id)::text[] AS cand_ids,
             bool_or(l.id = rw.cur_line_id) AS cur_in
      FROM roll_wo rw
      JOIN work_order_to_order_lines wl ON wl."workOrderId" = rw.wo_id AND wl."unlinkedAt" IS NULL
      JOIN order_lines l ON l.id = wl."orderLineId" AND l."cancelledAt" IS NULL
      JOIN orders o ON o.id = l."orderId" AND o.status <> 'CANCELLED'::"OrderStatus"
      WHERE o."customerId" = rw.customer_id
        AND (rw.branch_id IS NULL OR o."branchId" IS NULL OR o."branchId" = rw.branch_id)
        AND l."itemId" = rw.cur_item
        AND l."colorId" IS NOT DISTINCT FROM rw.cur_color
        AND (l.width IS NULL OR rw.cur_width IS NULL OR abs(l.width - rw.cur_width) <= ${tol})
      GROUP BY rw.alloc_id
    )
    SELECT b.alloc_id::text AS "allocId", b.sack_id::text AS "sackId", b.sack_no AS "sackNo", b.qty,
           b.shipment_id::text AS "shipmentId", b.shipment_no AS "shipmentNo", b.ts,
           b.customer_id::text AS "customerId", cu.name AS "customerName",
           b.cur_line_id::text AS "curLineId", b.cur_order_id::text AS "curOrderId",
           o.order_number AS "curOrderNumber", i.name AS "itemName", co.name AS "colorName",
           b.cur_width AS width, g.cand_ids AS "candIds", g.cur_in AS "curIn"
    FROM base b
    ${join} agg g ON g.alloc_id = b.alloc_id
    JOIN customers cu ON cu.id = b.customer_id
    JOIN LATERAL (SELECT "orderNumber" AS order_number FROM orders WHERE id = b.cur_order_id) o ON true
    JOIN items i ON i.id = b.cur_item
    LEFT JOIN colors co ON co.id = b.cur_color
    ${tailSql}
  `;
}

/** Liste cursor'ı: `base64url(iso|id)` — sıralama anahtarı (zaman, tahsis id) ile birebir. */
export function encodeMisallocationCursor(row: { ts: Date; allocId: string }): string {
  return Buffer.from(`${row.ts.toISOString()}|${row.allocId}`).toString("base64url");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bozuk cursor sessizce baştan başlatılmaz — 400 için `null` döner, çağıran fırlatır. */
export function decodeMisallocationCursor(raw: string): { ts: Date; id: string } | null {
  const [iso, id] = Buffer.from(raw, "base64url").toString("utf8").split("|");
  const ts = new Date(iso ?? "");
  if (Number.isNaN(ts.getTime()) || !id || !UUID_RE.test(id)) return null;
  return { ts, id };
}
