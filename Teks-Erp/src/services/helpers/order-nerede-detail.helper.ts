// SİPARİŞ "NEREDE?" — YAN PANEL (sözleşme §3). Liste ile aynı yükleyici + saf türetme.
//
// 2026-12-03 sadeleştirme (kullanıcı kararı): kart BİTMEMİŞ işi gösterir — `progress` alanı; adım çizgisi
// panelden kalktı. 2026-12-04: listedeki "Sevke hazır N top"un karşılığı kartta TEK satır — `ready` alanı
// (depoda / çuvalda kırılımı; Kapsama "Depo" çuvaldakini saymadığı için orada görünmüyordu). `workOrders` (adımlar · hazır · son hareket) ESKİ panel için
// aynı şekilde döner — alan kaldırılmadı; yeni panel onu okumaz.
import { OrderStatus, Prisma, RollStatus, StationType, StepStatus, WorkOrderStatus } from "@prisma/client";
import prisma from "../../lib/prisma";
import { AppError } from "../../utils/app-error";
import { factoryDateTimeTr } from "../../constants/time";
import { ACTIVE_ORDER_LINK } from "./order-link.helper";
import { ACTIVE_MOVEMENT } from "./roll-movement.helper";
import { whereRollsOfWorkOrders } from "./workorder-rolls.helper";
import {
  NEREDE_ACTIVE_WO,
  NEREDE_READY,
  NEREDE_WORKING,
  comparePlaces,
  daysText,
  fmtQty,
  piecesText,
  placeText,
  type Nerede,
} from "./order-nerede.helper";
import { loadNeredeContext, neredeOfRow, placesOf, rollsOfOrder, type LiveRoll, type NeredeLoad } from "./order-nerede-load.helper";

const WO_SELECT = {
  id: true,
  workOrderNumber: true,
  status: true,
  targetQuantity: true,
  targetItem: { select: { name: true, unit: true } },
  targetColor: { select: { code: true, name: true } },
  steps: {
    orderBy: { stepSequence: "asc" },
    select: { id: true, stepSequence: true, status: true, station: { select: { name: true, type: true } } },
  },
} satisfies Prisma.WorkOrderSelect;
type DetailWo = Prisma.WorkOrderGetPayload<{ select: typeof WO_SELECT }>;

// ── Yeni kart sözleşmesi (`progress`) ─────────────────────────────────────────
export type NeredeProgressKind = "RUNNING" | "DONE" | "NOT_STARTED" | "NO_WORK_ORDER" | "SHIPPED_ELSEWHERE" | "CLOSED";
export interface NeredeProgressLine {
  kind: "FASON" | "STEP" | "NOT_STARTED";
  /** Tam cümle — panel aynen basar ("Fasonda – Özbek Boya · 12 top · 3 gündür", "Tambur: 4 top · 12 dökme"). */
  text: string;
  rollCount: number;
  openCount: number;
  days: number | null;
}
export interface NeredeProgressWo {
  id: string;
  workOrderNumber: string;
  itemName: string | null;
  colorName: string | null;
  lines: NeredeProgressLine[];
  /** Yalnız işi süren İE'de (fabrika saatiyle); işe başlanmamış İE'de null. */
  lastMovementText: string | null;
}
export interface NeredeProgress {
  kind: NeredeProgressKind;
  /** Bitmemiş iş yoksa üst cümle ("Üretim bitti", "İşe başlanmadı", ...); iş sürerken null. */
  text: string | null;
  workOrders: NeredeProgressWo[];
}

const colorNameOf = (wo: DetailWo): string | null =>
  wo.targetColor ? `${wo.targetColor.code} ${wo.targetColor.name}`.trim() : null;

/** Bir İE'nin işi süren (aşamada · fasonda) topları → satırlar; rota sırasıyla. */
function workingLines(rolls: LiveRoll[], now: Date): NeredeProgressLine[] {
  return placesOf(rolls.filter((r) => NEREDE_WORKING.includes(r.status)), now)
    .sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name, "tr"))
    .map((p) => ({
      kind: p.kind === "FASON" ? "FASON" : "STEP",
      text: placeText(p),
      rollCount: p.rollCount,
      openCount: p.openCount,
      days: p.days,
    }));
}

/**
 * Kartın "bitmemiş iş" görünümü. Sıra: kapalı/iptal sipariş (mevcut cümle) → İE yok → işi süren İE'ler
 * (+ henüz başlanmamış İE'ler) → hiç top yok → "Toplar başka müşteriye gitti" → "Üretim bitti".
 */
export function deriveNeredeProgress(input: {
  orderStatus: OrderStatus;
  head: Nerede;
  wos: DetailWo[];
  ctx: NeredeLoad;
  lastByWo: Map<string, Date>;
  now: Date;
}): NeredeProgress {
  const { head, wos, ctx, lastByWo, now } = input;
  const out = (kind: NeredeProgressKind, text: string | null, rows: NeredeProgressWo[] = []): NeredeProgress => ({
    kind,
    text,
    workOrders: rows,
  });
  if (input.orderStatus === OrderStatus.CANCELLED || input.orderStatus === OrderStatus.COMPLETED) {
    return out("CLOSED", head.text);
  }
  if (wos.length === 0) return out("NO_WORK_ORDER", "İş emri açılmadı");
  const running: NeredeProgressWo[] = [];
  const notStarted: NeredeProgressWo[] = [];
  for (const wo of wos) {
    const base = { id: wo.id, workOrderNumber: wo.workOrderNumber, itemName: wo.targetItem?.name ?? null, colorName: colorNameOf(wo) };
    const lines = workingLines(ctx.rollsByWo.get(wo.id) ?? [], now);
    if (lines.length > 0) {
      const last = lastByWo.get(wo.id);
      running.push({ ...base, lines, lastMovementText: last ? factoryDateTimeTr(last) : null });
    } else if (!ctx.woWithAnyRoll.has(wo.id) && wo.status !== WorkOrderStatus.COMPLETED) {
      const line: NeredeProgressLine = { kind: "NOT_STARTED", text: "İşe başlanmadı", rollCount: 0, openCount: 0, days: null };
      notStarted.push({ ...base, lines: [line], lastMovementText: null });
    }
  }
  if (running.length > 0) return out("RUNNING", null, [...running, ...notStarted]);
  if (notStarted.length === wos.length) return out("NOT_STARTED", "İşe başlanmadı");
  if (notStarted.length > 0) return out("RUNNING", null, notStarted);
  if (head.kind === "SHIPPED_ELSEWHERE") return out("SHIPPED_ELSEWHERE", head.text);
  return out("DONE", "Üretim bitti");
}

// ── Sevke hazır özeti (`ready`) ───────────────────────────────────────────────
// 2026-12-04 (kullanıcı şikâyeti): listede "Sevke hazır · 6 top" yazıyor, yan panelde karşılığı yoktu —
// Kapsama "Depo" başka soruyu cevaplar (spec'e uyan, ÇUVALA GİRMEMİŞ serbest stok, her siparişe açık); canlıda
// sevke hazır topların %94'ü çuvalda (ölçüm 2026-12-04: 1394 / 1475). Bu özet listedeki sayının AYNI kümesidir:
// `rollsOfOrder` + `NEREDE_READY` (yer sınıflaması `placesOf` ile aynı) → parçaların toplamı = liste sayısı.
export type NeredeReadyPartKind = "WAREHOUSE" | "SACK" | "OTHER_SACK";
export interface NeredeReadyPart {
  kind: NeredeReadyPartKind;
  rollCount: number;
  /** "4 depoda" · "2 çuvalda" · "1 başka müşterinin çuvalında". */
  text: string;
}
export interface NeredeReadySack {
  sackNo: string;
  rollCount: number;
  /** Çuvalın müşterisi siparişin müşterisinden farklı (çuval müşterisi opsiyonel; boşsa false). */
  otherCustomer: boolean;
}
export interface NeredeReady {
  rollCount: number;
  openCount: number;
  qty: number;
  /** "Sevke hazır: 6 top · 1.840 m". */
  text: string;
  /** Toplamı `rollCount`a EŞİT kırılım (boş parça yazılmaz). */
  parts: NeredeReadyPart[];
  /** Çuvallar (çuval no sırasıyla) — panel ⓘ'de gösterir. */
  sacks: NeredeReadySack[];
}

const PART_TEXT: Record<NeredeReadyPartKind, string> = {
  WAREHOUSE: "depoda",
  SACK: "çuvalda",
  OTHER_SACK: "başka müşterinin çuvalında",
};

/** Sevke hazır topları (yer sınıflaması `placesOf` READY ile aynı). */
export const readyRollsOf = (rolls: LiveRoll[]): LiveRoll[] => rolls.filter((r) => NEREDE_READY.includes(r.status));

export type SackInfo = Map<string, { sackNo: string; customerId: string | null }>;

/**
 * Siparişin sevke hazır topları → özet + depoda/çuvalda kırılımı; hazır top yoksa null. Saf: çuval no +
 * müşterisi `sackInfo`dan (çağıran tek sorguda okur, `loadSackInfo`).
 */
export function readySummaryOf(rolls: LiveRoll[], orderCustomerId: string | null | undefined, sackInfo: SackInfo): NeredeReady | null {
  const ready = readyRollsOf(rolls);
  if (ready.length === 0) return null;
  const counts: Record<NeredeReadyPartKind, number> = { WAREHOUSE: 0, SACK: 0, OTHER_SACK: 0 };
  const sacks = new Map<string, NeredeReadySack>();
  for (const r of ready) {
    if (!r.sackId) {
      counts.WAREHOUSE += 1;
      continue;
    }
    const info = sackInfo.get(r.sackId);
    const other = !!info?.customerId && !!orderCustomerId && info.customerId !== orderCustomerId;
    counts[other ? "OTHER_SACK" : "SACK"] += 1;
    const s = sacks.get(r.sackId) ?? { sackNo: info?.sackNo ?? "?", rollCount: 0, otherCustomer: other };
    s.rollCount += 1;
    sacks.set(r.sackId, s);
  }
  const qty = Math.round(ready.reduce((a, r) => a + r.qty, 0) * 1000) / 1000;
  const openCount = ready.filter((r) => r.open).length;
  const parts = (Object.keys(PART_TEXT) as NeredeReadyPartKind[])
    .filter((k) => counts[k] > 0)
    .map((k) => ({ kind: k, rollCount: counts[k], text: `${counts[k]} ${PART_TEXT[k]}` }));
  return {
    rollCount: ready.length,
    openCount,
    qty,
    text: `Sevke hazır: ${piecesText(ready.length, openCount)} · ${fmtQty(qty)} m`,
    parts,
    sacks: [...sacks.values()].sort((a, b) => a.sackNo.localeCompare(b.sackNo, "tr")),
  };
}

/** Hazır topların çuvalları — en çok TEK sorgu (çuvalda hazır top yoksa sıfır). */
async function loadSackInfo(rolls: LiveRoll[]): Promise<SackInfo> {
  const ids = [...new Set(readyRollsOf(rolls).map((r) => r.sackId).filter((x): x is string => !!x))];
  if (ids.length === 0) return new Map();
  const rows = await prisma.sack.findMany({ where: { id: { in: ids } }, select: { id: true, sackNo: true, customerId: true } });
  return new Map(rows.map((s) => [s.id, { sackNo: s.sackNo, customerId: s.customerId }]));
}

// ── Son hareket ───────────────────────────────────────────────────────────────
/** Üyelerin (her durumdaki) durum damgası + iptal edilmemiş hareketleri — 2 sorgu. */
async function loadLastMovements(woIds: string[]): Promise<Map<string, Date>> {
  const lastByWo = new Map<string, Date>();
  if (woIds.length === 0) return lastByWo;
  const wanted = new Set(woIds);
  const members = await prisma.roll.findMany({
    where: whereRollsOfWorkOrders(woIds),
    select: {
      id: true,
      statusChangedAt: true,
      producedInStep: { select: { workOrderId: true } },
      currentStep: { select: { workOrderId: true } },
      batch: { select: { workOrderId: true } },
    },
  });
  const mv = members.length
    ? await prisma.rollMovement.groupBy({
        by: ["rollId"],
        where: { ...ACTIVE_MOVEMENT, rollId: { in: members.map((m) => m.id) } },
        _max: { enteredAt: true, exitedAt: true },
      })
    : [];
  const mvByRoll = new Map(mv.map((x) => [x.rollId, x._max]));
  const bump = (wo: string, d: Date | null | undefined): void => {
    if (!d) return;
    const p = lastByWo.get(wo);
    if (!p || d > p) lastByWo.set(wo, d);
  };
  for (const r of members) {
    for (const w of new Set([r.producedInStep?.workOrderId, r.currentStep?.workOrderId, r.batch?.workOrderId])) {
      if (!w || !wanted.has(w)) continue;
      bump(w, r.statusChangedAt);
      bump(w, mvByRoll.get(r.id)?.enteredAt);
      bump(w, mvByRoll.get(r.id)?.exitedAt);
    }
  }
  return lastByWo;
}

// ── Eski kart şekli (`workOrders`) — eski panel için korunur ─────────────────
function legacySteps(wo: DetailWo, rolls: LiveRoll[], now: Date) {
  return wo.steps.map((s) => {
    const here = rolls.filter((r) => r.stepId === s.id && !NEREDE_READY.includes(r.status));
    const qty = here.reduce((a, r) => a + r.qty, 0);
    const fason = placesOf(here.filter((r) => r.status === RollStatus.AT_SUBCONTRACTOR), now)
      .sort(comparePlaces)
      .map((p) => {
        const rs = here.filter((r) => r.status === RollStatus.AT_SUBCONTRACTOR && `FASON:${r.firmId ?? "?"}` === p.key);
        const pieces = piecesText(p.rollCount, p.openCount);
        return {
          firmId: rs[0]?.firmId ?? "",
          firmName: p.name,
          rollCount: p.rollCount,
          qty: rs.reduce((a, r) => a + r.qty, 0),
          days: p.days ?? 0,
          text: `${p.name || "Firma bilinmiyor"} · ${pieces} · ${daysText(p.days ?? 0)}`,
        };
      });
    const state: "DONE" | "CURRENT" | "TODO" =
      here.length > 0 || s.status === StepStatus.ACTIVE
        ? "CURRENT"
        : s.status === StepStatus.COMPLETED || s.status === StepStatus.SKIPPED
          ? "DONE"
          : "TODO";
    let text = s.station.name;
    if (fason.length > 0) {
      text += " · " + fason.map((f) => f.text.replace(/ · /g, ", ")).join("; ");
    } else if (here.length > 0) {
      text += ` · ${piecesText(here.length, here.filter((r) => r.open).length)} · ${fmtQty(qty)} m`;
    }
    const isExternal = s.station.type === StationType.EXTERNAL;
    return { id: s.id, sequence: s.stepSequence, name: s.station.name, isExternal, state, rollCount: here.length, qty, fason, text };
  });
}

function legacyWorkOrder(wo: DetailWo, rolls: LiveRoll[], last: Date | null, now: Date) {
  const ready = rolls.filter((r) => NEREDE_READY.includes(r.status));
  const readyQty = ready.reduce((a, r) => a + r.qty, 0);
  const readyPieces = piecesText(ready.length, ready.filter((r) => r.open).length);
  return {
    id: wo.id,
    workOrderNumber: wo.workOrderNumber,
    status: wo.status,
    itemName: wo.targetItem?.name ?? null,
    colorName: colorNameOf(wo),
    targetQuantity: wo.targetQuantity === null ? null : new Prisma.Decimal(wo.targetQuantity).toNumber(),
    unit: wo.targetItem?.unit ?? null,
    steps: legacySteps(wo, rolls, now),
    ready: {
      rollCount: ready.length,
      qty: readyQty,
      text: ready.length > 0 ? `Sevke hazır · ${readyPieces} · ${fmtQty(readyQty)} m` : "",
    },
    lastMovementAt: last ? last.toISOString() : null,
    lastMovementText: last ? factoryDateTimeTr(last) : null,
  };
}

export async function loadOrderNeredeDetail(orderId: string, now: Date = new Date()): Promise<unknown> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      manualClosedById: true,
      customerId: true,
      deadline: true,
      lines: {
        select: {
          quantity: true,
          shippedQty: true,
          unit: true,
          cancelledAt: true,
          workOrderLinks: { where: ACTIVE_ORDER_LINK, select: { workOrder: { select: WO_SELECT } } },
        },
      },
    },
  });
  if (!order) throw AppError.notFound("Sipariş bulunamadı.");

  const ctx = await loadNeredeContext([order], { shipCustomers: true });
  const head = neredeOfRow(order, ctx, now);

  const woMap = new Map<string, DetailWo>();
  for (const l of order.lines) {
    for (const link of l.workOrderLinks) {
      if (NEREDE_ACTIVE_WO.includes(link.workOrder.status)) woMap.set(link.workOrder.id, link.workOrder);
    }
  }
  const wos = [...woMap.values()].sort((a, b) => a.workOrderNumber.localeCompare(b.workOrderNumber, "tr"));
  const lastByWo = await loadLastMovements(wos.map((w) => w.id));

  const workOrders = wos.map((wo) => legacyWorkOrder(wo, ctx.rollsByWo.get(wo.id) ?? [], lastByWo.get(wo.id) ?? null, now));
  const progress = deriveNeredeProgress({ orderStatus: order.status, head: head.nerede, wos, ctx, lastByWo, now });
  const orderRolls = rollsOfOrder(ctx, order.id);
  const ready = readySummaryOf(orderRolls, order.customerId, await loadSackInfo(orderRolls));
  return { orderId: order.id, nerede: head.nerede, sevk: head.sevk, workOrders, progress, ready };
}
