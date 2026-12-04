// =============================================================================
// İŞ EMRİ "ÇIKAN TOPLAR" — donmuş çıkış kaydı + canlı "şu an" (2026-12-03)
// =============================================================================
// Küme: bugünkü üretim çıktısı tanımı (`producedOutputWhere`) — detay başlığı,
// liste metriği ve kapanış künyesiyle AYNI. Satırın sol yarısı ÇIKIŞ anıdır
// (`output-roll-exit.helper`), sağ yarısı topun BUGÜNKÜ durumu (`output-roll-now.helper`).
//
// Süzme · arama · sıralama · sayfalama · özet SUNUCUDA ve TEK where'den
// (`buildWhere`): liste ve özet şeridi aynı yüklemi okur; seçici sayıları faceted
// (kendi anahtarı hariç aynı where). Küme iş emri başınadır (yüzlerce top) —
// türetilmiş sütunla (çıkış tarihi/metresi) sıralama için eşleşen satırlar bellekte
// sıralanıp dilimlenir; `MAX_ROWS` aşılırsa açık hata (sessiz kesme yok).
// =============================================================================
import { Prisma, RollEntrySource, RollStatus } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { producedOutputWhere } from "./helpers/produced-output.helper";
import { loadQualityRoles, type QualityRoles } from "./helpers/quality-role.helper";
import { readyRoles } from "./helpers/ready-roll.helper";
import { readOrderReadyIncludesSecondQuality } from "./system-setting.service";
import {
  OUTPUT_QUALITY_KEYS, exitQualityCodeOf, exitQualityWhere, loadExitLedgerRows, loadFirstCloseLines, qualityKeyOf, qualityLabelOf,
  resolveExit, type ExitQtySource, type ExitQualitySource, type FrozenLine, type OutputQualityKey,
} from "./helpers/output-roll-exit.helper";
import { OUTPUT_NOW_KEYS, describeNow, nowKeyOf, nowKeyWhere, type OutputNow, type OutputNowKey } from "./helpers/output-roll-now.helper";
import { CHILD_ORDER, CUT_CHILD_WHERE, NOW_SELECT, loadCutTrees, nowRowOf, type OutputCutNode } from "./helpers/output-roll-lineage.helper";

const MAX_ROWS = 5000;
export const OUTPUT_SORT_KEYS = ["exitAt", "barcode", "batch", "exitQty", "now"] as const;
export type OutputSortKey = (typeof OUTPUT_SORT_KEYS)[number];

export interface OutputRollsQuery {
  batchIds?: string[];
  /** Verilmezse varsayılan: ayar kapalı → 1. kalite; açık → 1. + 2. kalite. */
  quality?: OutputQualityKey[];
  now?: OutputNowKey[];
  search?: string;
  sortBy?: OutputSortKey;
  sortOrder?: "asc" | "desc";
  cursor?: string;
  pageSize?: number;
}

export interface OutputRollItem {
  id: string;
  barcode: string | null;
  form: string;
  batchId: string | null;
  batchNumber: string | null;
  exitAt: string;
  exitQtyM: number;
  exitQualityCode: string | null;
  exitQualityLabel: string;
  exitQualityKey: OutputQualityKey;
  exitSource: { qty: ExitQtySource; quality: ExitQualitySource };
  now: OutputNow;
  /** Kesimle doğan çocuklar (alt satır, çok seviyeli) — sayıma/metreye GİRMEZ. */
  cutChildren: OutputCutNode[];
}

export interface OutputRollsResult {
  items: OutputRollItem[];
  nextCursor: string | null;
  total: number;
  summary: { count: number; exitMeters: number; byBatch: { batchId: string | null; batchNumber: string | null; count: number; exitMeters: number }[] };
  options: {
    batches: { id: string | null; batchNumber: string | null; count: number }[];
    quality: { key: OutputQualityKey; count: number }[];
    now: { key: OutputNowKey; count: number }[];
  };
  applied: { quality: OutputQualityKey[]; defaultQuality: OutputQualityKey[]; includeSecond: boolean };
}

interface Ctx {
  stepIds: string[];
  roles: QualityRoles;
  frozen: Map<string, FrozenLine>;
}
type Facet = "batch" | "quality" | "now";

const ROW_SELECT = {
  ...NOW_SELECT,
  id: true, barcode: true, form: true, batchId: true, width: true,
  initialQty: true, qualityGrade: true, entrySource: true, createdAt: true, finalizedAt: true,
  exitQualityGrade: true, exitWidth: true,
  batch: { select: { batchNumber: true, createdAt: true } },
  // Kesim çocukları ALT SATIRDIR: çıkan top sayılmaz, başlık metresine eklenmez
  // (`producedOutputWhere` onları zaten dışarıda tutar — çift sayım yok). Burada yalnız
  // ilk seviye barkodlar ("Kesildi → N top"); çok seviyeli ağaç sayfa için `loadCutTrees`.
  children: { where: CUT_CHILD_WHERE, orderBy: CHILD_ORDER, select: { barcode: true } },
} satisfies Prisma.RollSelect;
type Row = Prisma.RollGetPayload<{ select: typeof ROW_SELECT }>;

function buildWhere(ctx: Ctx, q: Required<Pick<OutputRollsQuery, "quality">> & OutputRollsQuery, omit?: Facet): Prisma.RollWhereInput {
  const and: Prisma.RollWhereInput[] = [producedOutputWhere(ctx.stepIds)];
  if (omit !== "batch" && q.batchIds && q.batchIds.length > 0) {
    // "none" = partisiz top seçeneği (eski kayıt).
    const ids = q.batchIds.filter((b) => b !== "none");
    const ors: Prisma.RollWhereInput[] = [];
    if (ids.length > 0) ors.push({ batchId: { in: ids } });
    if (q.batchIds.includes("none")) ors.push({ batchId: null });
    and.push({ OR: ors });
  }
  if (omit !== "quality") and.push(exitQualityWhere(q.quality, ctx.roles, ctx.frozen));
  if (omit !== "now" && q.now && q.now.length > 0) and.push({ OR: q.now.map(nowKeyWhere) });
  const s = q.search?.trim();
  // Kesim çocuğunun barkodu da ana satırı bulur (alt satırda görünür).
  if (s) and.push({ OR: [{ barcode: { contains: s, mode: "insensitive" } }, { children: { some: { ...CUT_CHILD_WHERE, barcode: { contains: s, mode: "insensitive" } } } }] });
  return { AND: and };
}

function toItem(r: Row, ctx: Ctx, ledger: Awaited<ReturnType<typeof loadExitLedgerRows>>): OutputRollItem {
  const exit = resolveExit(r, ledger, ctx.frozen);
  const now = describeNow(
    nowRowOf(r, r.children.map((c) => c.barcode)),
    {
      qtyM: exit.qtyM,
      // Kalite ve en değişikliği yalnız donmuş kaynak (çıkış kolonu / künye) varsa söylenir — yoksa izi yok.
      qualityLabel: exit.qualitySource !== "CANLI" ? qualityLabelOf(exit.qualityCode, ctx.roles) : null,
      currentQualityLabel: qualityLabelOf(r.qualityGrade, ctx.roles),
      width: exit.frozenWidth,
      currentWidth: r.width != null ? Number(r.width) : null,
    },
  );
  return {
    id: r.id, barcode: r.barcode, form: r.form, batchId: r.batchId, batchNumber: r.batch?.batchNumber ?? null,
    exitAt: exit.at.toISOString(), exitQtyM: exit.qtyM, exitQualityCode: exit.qualityCode,
    exitQualityLabel: qualityLabelOf(exit.qualityCode, ctx.roles), exitQualityKey: qualityKeyOf(exit.qualityCode, ctx.roles),
    exitSource: { qty: exit.qtySource, quality: exit.qualitySource }, now,
    cutChildren: [], // sayfa dilimlendikten sonra `loadCutTrees` doldurur
  };
}

const NOW_ORDER = new Map(OUTPUT_NOW_KEYS.map((k, i) => [k, i]));
function comparator(sortBy: OutputSortKey, batchAt: Map<string | null, number>): (a: OutputRollItem, b: OutputRollItem) => number {
  switch (sortBy) {
    case "barcode": return (a, b) => (a.barcode ?? "").localeCompare(b.barcode ?? "", "tr");
    // Parti numarası benzersiz değil ve sıralamada kullanılmaz: partinin doğuş anı.
    case "batch": return (a, b) => (batchAt.get(a.batchId) ?? 0) - (batchAt.get(b.batchId) ?? 0);
    case "exitQty": return (a, b) => a.exitQtyM - b.exitQtyM;
    case "now": return (a, b) => (NOW_ORDER.get(a.now.key) ?? 0) - (NOW_ORDER.get(b.now.key) ?? 0);
    case "exitAt": return (a, b) => a.exitAt.localeCompare(b.exitAt);
  }
}

async function facets(ctx: Ctx, q: Parameters<typeof buildWhere>[1]): Promise<OutputRollsResult["options"]> {
  const byBatch = await prisma.roll.groupBy({ by: ["batchId"], where: buildWhere(ctx, q, "batch"), _count: { _all: true } });
  const batchRows = await prisma.batch.findMany({
    where: { id: { in: byBatch.map((b) => b.batchId).filter((x): x is string => !!x) } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, batchNumber: true },
  });
  const countOf = new Map(byBatch.map((b) => [b.batchId, b._count._all]));
  const batches: OutputRollsResult["options"]["batches"] = batchRows.map((b) => ({ id: b.id, batchNumber: b.batchNumber, count: countOf.get(b.id) ?? 0 }));
  if (countOf.has(null)) batches.push({ id: null, batchNumber: null, count: countOf.get(null)! });

  const qRows = await prisma.roll.findMany({ where: buildWhere(ctx, q, "quality"), select: { id: true, qualityGrade: true, exitQualityGrade: true } });
  const qCount = new Map<OutputQualityKey, number>();
  for (const r of qRows) {
    const { code } = exitQualityCodeOf(r, ctx.frozen);
    const k = qualityKeyOf(code, ctx.roles);
    qCount.set(k, (qCount.get(k) ?? 0) + 1);
  }
  const nRows = await prisma.roll.findMany({
    where: buildWhere(ctx, q, "now"),
    select: { status: true, shipmentId: true, returns: { where: { cancelledAt: null }, select: { id: true }, take: 1 } },
  });
  const nCount = new Map<OutputNowKey, number>();
  for (const r of nRows) {
    const k = nowKeyOf({ status: r.status, shipmentId: r.shipmentId, hasActiveReturn: r.returns.length > 0 });
    nCount.set(k, (nCount.get(k) ?? 0) + 1);
  }
  return {
    batches,
    quality: OUTPUT_QUALITY_KEYS.map((key) => ({ key, count: qCount.get(key) ?? 0 })),
    now: OUTPUT_NOW_KEYS.map((key) => ({ key, count: nCount.get(key) ?? 0 })),
  };
}

export class WorkOrderOutputRollsService {
  async list(workOrderId: string, query: OutputRollsQuery): Promise<{ success: true; data: OutputRollsResult }> {
    const wo = await prisma.workOrder.findUnique({ where: { id: workOrderId }, select: { id: true, steps: { select: { id: true } } } });
    if (!wo) throw AppError.notFound("İş emri bulunamadı");
    const includeSecond = await readOrderReadyIncludesSecondQuality();
    const defaultQuality = readyRoles(includeSecond) as OutputQualityKey[];
    const ctx: Ctx = {
      stepIds: wo.steps.map((s) => s.id),
      roles: await loadQualityRoles(prisma),
      frozen: await loadFirstCloseLines(prisma, workOrderId),
    };
    const q = { ...query, quality: query.quality ?? defaultQuality };
    const where = buildWhere(ctx, q);
    const total = await prisma.roll.count({ where });
    if (total > MAX_ROWS) {
      throw AppError.badRequest(`Liste ${total} top içeriyor (en fazla ${MAX_ROWS}) — parti ya da durum filtresiyle daraltın.`);
    }
    const rows = await prisma.roll.findMany({ where, select: ROW_SELECT, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    const ledger = await loadExitLedgerRows(prisma, rows.map((r) => r.id));
    const items = rows.map((r) => toItem(r, ctx, ledger));

    const batchAt = new Map<string | null, number>(rows.map((r) => [r.batchId, r.batch?.createdAt.getTime() ?? 0]));
    const cmp = comparator(query.sortBy ?? "exitAt", batchAt);
    const dir = query.sortOrder === "desc" ? -1 : 1;
    items.sort((a, b) => dir * cmp(a, b) || a.id.localeCompare(b.id));

    const byBatch = new Map<string | null, { batchId: string | null; batchNumber: string | null; count: number; exitMeters: number }>();
    for (const it of items) {
      const g = byBatch.get(it.batchId) ?? { batchId: it.batchId, batchNumber: it.batchNumber, count: 0, exitMeters: 0 };
      g.count += 1;
      g.exitMeters += it.exitQtyM;
      byBatch.set(it.batchId, g);
    }
    const offset = Math.max(0, Number.parseInt(query.cursor ?? "0", 10) || 0);
    const pageSize = Math.min(200, Math.max(1, query.pageSize ?? 50));
    const page = items.slice(offset, offset + pageSize);
    const cutIds = new Set(rows.filter((r) => r.children.length > 0).map((r) => r.id));
    const trees = await loadCutTrees(prisma, page.filter((it) => cutIds.has(it.id)).map((it) => it.id));
    for (const it of page) it.cutChildren = trees.get(it.id) ?? [];
    const exitMeters = items.reduce((s, it) => s + it.exitQtyM, 0);
    return {
      success: true,
      data: {
        items: page,
        nextCursor: offset + pageSize < items.length ? String(offset + pageSize) : null,
        total,
        summary: {
          count: items.length,
          exitMeters: Math.round(exitMeters * 1000) / 1000,
          byBatch: [...byBatch.values()]
            .sort((a, b) => (batchAt.get(a.batchId) ?? 0) - (batchAt.get(b.batchId) ?? 0))
            .map((g) => ({ ...g, exitMeters: Math.round(g.exitMeters * 1000) / 1000 })),
        },
        options: await facets(ctx, q),
        applied: { quality: q.quality, defaultQuality, includeSecond },
      },
    };
  }
}

export const workOrderOutputRollsService = new WorkOrderOutputRollsService();
