// SİPARİŞ "NEREDE?" — YÜKLEYİCİ (liste sayfası). Saf türetme `order-nerede.helper.ts`te;
// sorgu bütçesi sayfa başına SABİT (İE/sipariş sayısından bağımsız).
import { Prisma, RollForm, RollStatus, StationKind, WorkOrderStatus } from "@prisma/client";
import prisma from "../../lib/prisma";
import { outstandingItemOfOpenDispatch } from "./fason-open-dispatch.helper";
import { LIVE_ROLL } from "./live-ref-where.helper";
import { STEP_QUALITY_SELECT } from "./quality-station.helper";
import { loadReadyPolicy, readyRollWhere, type ReadyPolicy } from "./ready-roll.helper";
import { whereRollsOfWorkOrders, workOrderHasRollWhere } from "./workorder-rolls.helper";
import {
  NEREDE_ACTIVE_WO,
  NEREDE_READY,
  NEREDE_WORKING,
  deriveOrderNerede,
  deriveOrderSevk,
  factoryDaysBetween,
  type Nerede,
  type NeredeLineInput,
  type NeredeOrderInput,
  type NeredePlace,
  type Sevk,
} from "./order-nerede.helper";

// ── Yükleyici (liste sayfası + detay ortak) ──────────────────────────────────
/** Liste `defaultInclude` şeklinin okunan parçası. */
export interface NeredeOrderRow extends NeredeOrderInput {
  id: string;
  /** Siparişin müşterisi — "Toplar başka müşteriye gitti" karşılaştırması (yoksa o dal kapalı). */
  customerId?: string;
  lines?: Array<NeredeLineInput & { workOrderLinks?: Array<{ workOrder: { id: string; status: WorkOrderStatus } }> }>;
}
/** Yükleyicinin okuduğu parça: yalnız sipariş kimliği + aktif bağların İE durumu (patron bulutu `siparis.uretim` de bunu verir). */
export interface NeredeLoadRow {
  id: string;
  lines?: Array<{ workOrderLinks?: Array<{ workOrder: { id: string; status: WorkOrderStatus } }> }>;
}

export interface LiveRoll {
  id: string;
  status: RollStatus;
  qty: number;
  /** Açık form (`RollForm.ACIK`) — sahada "dökme"; değilse top (rulo). */
  open: boolean;
  stepId: string | null;
  stepWoId: string | null;
  sequence: number;
  stationName: string | null;
  /** Bulunduğu adımın istasyon türü + kalite yeteneği (kaba aşama adı için; `STEP_QUALITY_SELECT`). */
  station: { kind: StationKind; appliesQuality: boolean } | null;
  woIds: string[];
  firmId: string | null;
  firmName: string | null;
  dispatchedAt: Date | null;
  /**
   * Topun durduğu çuval; null = çuvala girmemiş. Yalnız skaler (liste sorgu bütçesi değişmez); çuval no +
   * müşterisini yan panel (`order-nerede-detail.helper` `readySummaryOf`) kendisi okur.
   */
  sackId: string | null;
}

export interface NeredeLoad {
  /** Sipariş id → aktif İE id kümesi. */
  woIdsByOrder: Map<string, string[]>;
  liveRolls: LiveRoll[];
  rollsByWo: Map<string, LiveRoll[]>;
  woWithAnyRoll: Set<string>;
  /**
   * Canlı yeri olmayan (yükleyicinin getirmediği) İE'lerden elinde hâlâ CANLI topu (`LIVE_ROLL`: gönderilmemiş,
   * tüketilmemiş, fire/iptal değil) olanlar — sayılmayan 2. kalite ya da fire kaliteli top depoda duruyor
   * (2026-12-03). Böyle İE "Üretilen toplar gönderildi" demez, "Üretim bitti" der.
   */
  woWithHeldRoll: Set<string>;
  /**
   * Canlı topu olmayan İE id → sevk edilmiş (SHIPPED) toplarının gittiği müşteriler (sevkiyat ya da fasondan
   * doğrudan sevk). Yalnız `shipCustomers` istenince dolar; patron bulutu `uretim` bunu okumaz.
   */
  shipCustomersByWo: Map<string, Set<string>>;
}

export interface NeredeLoadOptions {
  /** Sevk edilmiş topların müşterilerini de yükle (panel "Nerede?" listesi + yan panel). Sayfa başına +1 sorgu. */
  shipCustomers?: boolean;
  /**
   * "Sevke hazır" politikası (ayar + kalite kataloğu). Verilmezse yükleyici kendisi okur (+2 sorgu). Liste
   * süzgeci ile aynı anlık görüntüyü paylaşmak için çağıran önceden yükleyip verebilir.
   */
  readyPolicy?: ReadyPolicy;
}

function activeWoIdsOf(row: NeredeLoadRow): string[] {
  const set = new Set<string>();
  for (const l of row.lines ?? []) {
    for (const link of l.workOrderLinks ?? []) {
      if (NEREDE_ACTIVE_WO.includes(link.workOrder.status)) set.add(link.workOrder.id);
    }
  }
  return [...set];
}

/**
 * Sayfadaki bütün siparişler için SABİT sayıda sorgu (en çok 4 + politika 2; `shipCustomers` ile +1).
 * Getirilen toplar: işi süren (üretimde · fasonda) + `readyRollWhere`e uyan sevke hazır. Sayılmayan hazır top
 * (ayar kapalıyken 2. kalite, fire) hiç getirilmez → ne sayılır ne "yer" olur; İE'nin "topu oldu mu" bilgisi
 * yine de `woWithAnyRoll` sorgusundan gelir.
 */
export async function loadNeredeContext(rows: readonly NeredeLoadRow[], opts: NeredeLoadOptions = {}): Promise<NeredeLoad> {
  const woIdsByOrder = new Map<string, string[]>();
  const allWo = new Set<string>();
  for (const r of rows) {
    const ids = activeWoIdsOf(r);
    woIdsByOrder.set(r.id, ids);
    ids.forEach((id) => allWo.add(id));
  }
  const woIds = [...allWo];
  const rollsByWo = new Map<string, LiveRoll[]>();
  const woWithAnyRoll = new Set<string>();
  const woWithHeldRoll = new Set<string>();
  const shipCustomersByWo = new Map<string, Set<string>>();
  if (woIds.length === 0) return { woIdsByOrder, liveRolls: [], rollsByWo, woWithAnyRoll, woWithHeldRoll, shipCustomersByWo };

  const policy = opts.readyPolicy ?? (await loadReadyPolicy());
  const raw = await prisma.roll.findMany({
    where: {
      AND: [{ OR: [{ status: { in: NEREDE_WORKING } }, readyRollWhere(policy)] }, whereRollsOfWorkOrders(woIds)],
    },
    select: {
      id: true,
      status: true,
      form: true,
      currentQty: true,
      currentStepId: true,
      producedInStep: { select: { workOrderId: true } },
      currentStep: { select: { workOrderId: true, stepSequence: true, station: { select: { name: true, ...STEP_QUALITY_SELECT } } } },
      batch: { select: { workOrderId: true } },
      sackId: true,
    },
  });

  const subIds = raw.filter((r) => r.status === RollStatus.AT_SUBCONTRACTOR).map((r) => r.id);
  const firmByRoll = new Map<string, { firmId: string; firmName: string; at: Date }>();
  if (subIds.length > 0) {
    const items = await prisma.subcontractorDispatchItem.findMany({
      where: { AND: [outstandingItemOfOpenDispatch(), { rollId: { in: subIds } }] },
      select: {
        rollId: true,
        dispatch: { select: { dispatchedAt: true, subcontractorId: true, subcontractor: { select: { name: true } } } },
      },
    });
    for (const it of items) {
      if (!it.rollId) continue;
      const prev = firmByRoll.get(it.rollId);
      // Birden çok açık sevk (beklenmez; ölçüm 534/534 tek) → en yenisi topun bulunduğu yerdir.
      if (!prev || it.dispatch.dispatchedAt > prev.at) {
        firmByRoll.set(it.rollId, {
          firmId: it.dispatch.subcontractorId,
          firmName: it.dispatch.subcontractor.name,
          at: it.dispatch.dispatchedAt,
        });
      }
    }
  }

  const wanted = new Set(woIds);
  const liveRolls: LiveRoll[] = raw.map((r) => {
    const ws = new Set<string>();
    for (const w of [r.producedInStep?.workOrderId, r.currentStep?.workOrderId, r.batch?.workOrderId]) {
      if (w && wanted.has(w)) ws.add(w);
    }
    const f = firmByRoll.get(r.id);
    const st = r.currentStep?.station;
    const roll: LiveRoll = {
      id: r.id,
      status: r.status,
      qty: new Prisma.Decimal(r.currentQty).toNumber(),
      open: r.form === RollForm.ACIK,
      stepId: r.currentStepId,
      stepWoId: r.currentStep?.workOrderId ?? null,
      sequence: r.currentStep?.stepSequence ?? 0,
      stationName: st?.name ?? null,
      station: st ? { kind: st.kind, appliesQuality: st.appliesQuality } : null,
      woIds: [...ws],
      firmId: f?.firmId ?? null,
      firmName: f?.firmName ?? null,
      dispatchedAt: f?.at ?? null,
      sackId: r.sackId,
    };
    for (const w of roll.woIds) {
      const arr = rollsByWo.get(w) ?? [];
      arr.push(roll);
      rollsByWo.set(w, arr);
      woWithAnyRoll.add(w);
    }
    return roll;
  });

  const noLive = woIds.filter((w) => !woWithAnyRoll.has(w));
  if (noLive.length > 0) {
    const had = await woIdsHavingRoll(noLive, {});
    had.forEach((id) => woWithAnyRoll.add(id));
    // Topu olmuş ama yeri olmayan İE'den elinde hâlâ canlı top (sayılmayan 2. kalite / fire depoda) kalan.
    if (had.length > 0) (await woIdsHavingRoll(had, LIVE_ROLL)).forEach((id) => woWithHeldRoll.add(id));
    if (opts.shipCustomers) await loadShipCustomers(noLive, shipCustomersByWo);
  }
  return { woIdsByOrder, liveRolls, rollsByWo, woWithAnyRoll, woWithHeldRoll, shipCustomersByWo };
}

/** Verilen İE'lerden `rollWhere`e uyan en az bir topu (üç yolun herhangi biriyle) olanlar — TEK sorgu. */
async function woIdsHavingRoll(woIds: string[], rollWhere: Prisma.RollWhereInput): Promise<string[]> {
  const rows = await prisma.workOrder.findMany({
    where: { AND: [{ id: { in: woIds } }, workOrderHasRollWhere(rollWhere)] },
    select: { id: true },
  });
  return rows.map((w) => w.id);
}

/**
 * Elde topu kalmamış İE'lerin SEVK EDİLMİŞ topları kime gitti — sayfa başına TEK sorgu (İE listesiyle).
 * Ham SQL: Prisma ilişki seçimi (adım/parti/sevkiyat/doğrudan sevk) 6 ayrı sorguya bölünür ve bütün sevkli
 * topları taşır; burada yalnız DISTINCT (İE, müşteri) çifti döner. Top→İE üç yolu `whereRollsOfWorkOrders`
 * ile AYNI (üretildiği adım · durduğu adım · parti; emsal `misallocation-candidates.helper.ts`).
 */
async function loadShipCustomers(woIds: string[], out: Map<string, Set<string>>): Promise<void> {
  const pairs = await prisma.$queryRaw<Array<{ woId: string; customerId: string }>>`
    WITH rw AS (
      SELECT st."workOrderId" AS wo_id, r."shipmentId", r."directShipmentId"
        FROM work_order_steps st JOIN rolls r ON r."producedInStepId" = st.id AND r.status = 'SHIPPED'
       WHERE st."workOrderId" = ANY(${woIds}::uuid[])
      UNION
      SELECT st."workOrderId", r."shipmentId", r."directShipmentId"
        FROM work_order_steps st JOIN rolls r ON r."currentStepId" = st.id AND r.status = 'SHIPPED'
       WHERE st."workOrderId" = ANY(${woIds}::uuid[])
      UNION
      SELECT b."workOrderId", r."shipmentId", r."directShipmentId"
        FROM batches b JOIN rolls r ON r."batchId" = b.id AND r.status = 'SHIPPED'
       WHERE b."workOrderId" = ANY(${woIds}::uuid[])
    )
    SELECT DISTINCT rw.wo_id::text AS "woId", COALESCE(s."customerId", ds."customerId")::text AS "customerId"
      FROM rw
      LEFT JOIN shipments s ON s.id = rw."shipmentId"
      LEFT JOIN direct_shipments ds ON ds.id = rw."directShipmentId"
     WHERE COALESCE(s."customerId", ds."customerId") IS NOT NULL`;
  for (const p of pairs) {
    const set = out.get(p.woId) ?? new Set<string>();
    set.add(p.customerId);
    out.set(p.woId, set);
  }
}

/**
 * Elde top yokken: siparişin İE'lerinden sevk edilen toplar YALNIZ başka müşterilere mi gitti? Bir top bile
 * siparişin müşterisine gittiyse ya da sevk edilmiş topun müşterisi bilinmiyorsa false (bugünkü cümle kalır).
 */
export function shippedElsewhereOf(ctx: NeredeLoad, orderId: string, customerId: string | undefined): boolean {
  if (!customerId) return false;
  let other = false;
  for (const w of ctx.woIdsByOrder.get(orderId) ?? []) {
    for (const c of ctx.shipCustomersByWo.get(w) ?? []) {
      if (c === customerId) return false;
      other = true;
    }
  }
  return other;
}

/**
 * Bir top kümesini yerlere ayırır (sipariş satırı ve İE kartı aynı ayrımı kullanır). `stepName` aşama yerinin
 * adını verir: panel istasyon adını (varsayılan), patron bulutu kaba aşama adını (`work-order-facts uretimStepName`).
 */
export function placesOf(
  rolls: LiveRoll[],
  now: Date = new Date(),
  stepName: (r: LiveRoll) => string = (r) => r.stationName ?? "Üretim",
): NeredePlace[] {
  const m = new Map<string, NeredePlace>();
  for (const r of rolls) {
    let kind: NeredePlace["kind"];
    let key: string;
    let name: string;
    if (NEREDE_READY.includes(r.status)) {
      kind = "READY"; key = "READY"; name = "";
    } else if (r.status === RollStatus.AT_SUBCONTRACTOR) {
      kind = "FASON"; key = `FASON:${r.firmId ?? "?"}`; name = r.firmName ?? "";
    } else {
      kind = "STEP"; name = stepName(r); key = `STEP:${name}`;
    }
    const p = m.get(key) ?? { kind, key, name, rollCount: 0, openCount: 0, sequence: kind === "READY" ? Number.MAX_SAFE_INTEGER : 0, days: null };
    p.rollCount += 1;
    if (r.open) p.openCount += 1;
    if (kind !== "READY") p.sequence = Math.max(p.sequence, r.sequence);
    if (kind === "FASON" && r.dispatchedAt) {
      p.days = Math.max(p.days ?? 0, factoryDaysBetween(r.dispatchedAt, now));
    }
    m.set(key, p);
  }
  return [...m.values()];
}

/** Siparişin canlı topları (bir top birden çok İE yoluyla gelse de bir kez sayılır). */
export function rollsOfOrder(ctx: NeredeLoad, orderId: string): LiveRoll[] {
  const seen = new Map<string, LiveRoll>();
  for (const w of ctx.woIdsByOrder.get(orderId) ?? []) {
    for (const r of ctx.rollsByWo.get(w) ?? []) seen.set(r.id, r);
  }
  return [...seen.values()];
}

export function neredeOfRow(row: NeredeOrderRow, ctx: NeredeLoad, now: Date = new Date()): { nerede: Nerede; sevk: Sevk } {
  const wos = ctx.woIdsByOrder.get(row.id) ?? [];
  const nerede = deriveOrderNerede(
    row,
    {
      activeWoCount: wos.length,
      places: placesOf(rollsOfOrder(ctx, row.id), now),
      anyRoll: wos.some((w) => ctx.woWithAnyRoll.has(w)),
      anyHeld: wos.some((w) => ctx.woWithHeldRoll.has(w)),
      shippedElsewhere: shippedElsewhereOf(ctx, row.id, row.customerId),
    },
    now,
  );
  return { nerede, sevk: deriveOrderSevk(row, row.lines ?? []) };
}

/** Liste sayfasını zenginleştirir (offset + cursor). Satır başına sorgu YOK. */
export async function attachNerede<T>(rows: T[], now: Date = new Date(), readyPolicy?: ReadyPolicy): Promise<T[]> {
  const typed = rows as unknown as NeredeOrderRow[];
  const ctx = await loadNeredeContext(typed, { shipCustomers: true, readyPolicy });
  return typed.map((r) => ({ ...r, ...neredeOfRow(r, ctx, now) })) as unknown as T[];
}
