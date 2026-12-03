// =============================================================================
// BEKÇİ — AKTİVİTE OKUNURLUĞU (2026-12-03)
// =============================================================================
// Denetçi Aktivite ekranında UUID/tablo adı değil numara ve tek cümle görür.
// Bu bekçi backend sözleşmesini tutar:
//   §1 Kayıt etiketi haritası bayat değil (tablo + kolon information_schema'da)
//   §2 Harita ∩ yasak liste (finans · dokuma · gizli) = ∅
//   §3 Kayıt etiketi: top barkodu; LABEL_PRINT_EVENT'te top ve çuval AYRI doğru;
//      barkodsuz top; hayalet UUID ve yasak tablo → etiket yok
//   §4 50 satırlık sayfada FİZİKSEL TABLO BAŞINA TEK SORGU (çalıştırıcı sayılır)
//   §5 Zod şeması q / deviceId / sort'u SİLMİYOR (allowlist tuzağı); cihaz
//      filtresi tarih penceresi ister; mesajlar Türkçe
//   §6 Liste: q=barkod yalnız o topun satırları, 2. sayfa (cursor) da süzülü;
//      bilinmeyen q → boş + eslesen:[]; q+tarih AND; deviceId; sort=oldest cursor
//      doğru; özet/oldNotes; ham oldData/newData listede yok; arşiv paritesi
//   §7 Ayrıntı: recordLabel + deviceName + refLabels
//   §8 Audit yükü: etiket basımında `peripheralName`
//   §9 Cihaz ucu: listDevices; rota `/:id`den önce
//
// Fikstür `TEST-AKT-${pid}` damgalı; temizlik finally'de, FK sırasıyla.
//
// ⭐ NEGATİF SONDA (2026-12-03, üçü ayrı ayrı ölçüldü, her biri geri alındı):
//   N1 admin.routes.ts şemasından `q` satırı silindi → §5 "q şemadan geçer"
//      KIRMIZI (Zod anahtarı sessizce eler).
//   N2 system-log.service.ts list(): cursor varken `where` yerine arama'sız
//      süzgeç kullanıldı → §6 "2. sayfa da yalnız o top" KIRMIZI.
//   N3 AUDIT_RECORD_SOURCES'a `CHEQUE: [{ table: "cheques", column: "chequeNo" }]`
//      eklendi → §2 "harita ∩ yasak = ∅" KIRMIZI (CHEQUE, cheques); §1 de
//      kırmızı (kolon adı uydurmaydı) ama sondanın hedefi §2'dir.
//   Ölçülen: N1 2 · N2 4 · N3 2 kırmızı kontrol; temiz koşum 53/53.
// Koşum: npx tsx scripts/run-all-tests.ts aktivite_okunur
// =============================================================================
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { ItemType, Prisma, RollStatus, RollEntrySource, SystemLogCategory } from "@prisma/client";
import prisma from "../src/lib/prisma";
import { firstGrade } from "./fixture-quality-grade";
import { systemLogListQuerySchema } from "../src/routes/admin.routes";
import { SystemLogService } from "../src/services/system-log.service";
import { ShippingService } from "../src/services/shipping.service";
import { LabelService } from "../src/services/label.service";
import {
  AUDIT_RECORD_SOURCES,
  AUDIT_SEARCH_SOURCES,
  AUDIT_FIELD_SOURCES,
  isForbiddenAuditTable,
  resolveRecordLabels,
  recordKey,
  type SqlRunner,
} from "../src/services/helpers/audit-value-resolver";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) { pass++; console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`); }
  else { fail++; console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`); }
}

type Row = {
  id: string; tableName: string; recordId: string; createdAt: Date;
  recordLabel: string | null; deviceName: string | null;
  ozet: Record<string, unknown>; changes: Array<{ field: string; old: unknown; new: unknown }> | null;
  oldData?: unknown; newData?: unknown;
};
type ListRes = {
  data: Row[];
  pagination: { nextCursor: string | null; hasMore: boolean };
  arama?: { q: string; eslesen: Array<{ tableName: string | null; recordId: string; label: string | null }> };
};
const asList = (r: unknown) => r as ListRes;

const STAMP = `TEST-AKT-${process.pid}`;
const GHOST = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";

async function main(): Promise<void> {
  // ── §1 Harita bayat değil ────────────────────────────────────────────────
  const cols = await prisma.$queryRaw<Array<{ t: string; c: string }>>(
    Prisma.sql`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  const colSet = new Set(cols.map((x) => `${x.t}.${x.c}`));
  const allSources = [
    ...Object.values(AUDIT_RECORD_SOURCES).flat(),
    ...AUDIT_SEARCH_SOURCES,
  ];
  const stale = allSources.filter((s) => !colSet.has(`${s.table}.${s.column}`) || !colSet.has(`${s.table}.id`));
  check("§1 kayıt etiketi + arama haritası bayat değil (tablo+kolon var)", stale.length === 0,
    stale.map((s) => `${s.table}.${s.column}`).join(", "));
  check("§1 körlük zemini: harita dolu", Object.keys(AUDIT_RECORD_SOURCES).length >= 30,
    `${Object.keys(AUDIT_RECORD_SOURCES).length} anahtar`);

  // ── §2 Harita ∩ yasak liste = ∅ ──────────────────────────────────────────
  const forbiddenHits = [
    ...Object.keys(AUDIT_RECORD_SOURCES).filter(isForbiddenAuditTable),
    ...allSources.map((s) => s.table).filter(isForbiddenAuditTable),
    ...Object.values(AUDIT_FIELD_SOURCES).map((s) => s.table).filter(isForbiddenAuditTable),
  ];
  check("§2 harita ∩ yasak = ∅ (finans · dokuma · gizli ad çözülmez)", forbiddenHits.length === 0, forbiddenHits.join(", "));
  const mustForbid = ["CHEQUE", "PAYMENT_ALLOCATION", "INVOICE", "CARI_ACCOUNT", "CASH_TRANSACTION", "EXCHANGE_RATE",
    "RECONCILIATION_LETTER", "PURCHASE_ORDER", "ITEM_PRICE", "GOODS_RECEIPT", "WEAVING_ORDER", "WARP_SPEC", "YARN_LOT",
    "USER_QUICK_PIN", "USER_PASSWORD", "USER_CARD_TOKEN", "totp_enrollments", "user_recovery_codes", "sessions",
    "system_settings", "number_series", "cheques", "goods_receipts"];
  const notForbidden = mustForbid.filter((t) => !isForbiddenAuditTable(t));
  check("§2 yasak desen beklenen her tabloyu kapsar", notForbidden.length === 0, notForbidden.join(", "));
  check("§2 yasak desen meşru tabloyu (ROLL/SACK/ITEM) kapsamaz",
    !["ROLL", "SACK", "ITEM", "SHIPMENT", "ORDER"].some(isForbiddenAuditTable));

  // ── Fikstür ──────────────────────────────────────────────────────────────
  // Ürün de kendi fikstürümüz (ortamdaki "herhangi bir aktif ürün"e bağlanmaz, [TD-17]).
  const item = await prisma.item.create({
    data: { code: STAMP, name: `${STAMP} KUMAS`, itemType: ItemType.FABRIC }, select: { id: true },
  });
  const ship = new ShippingService();
  const labels = new LabelService();
  const rollIds: string[] = [];
  const sackIds: string[] = [];
  let customerId: string | null = null;
  let peripheralId: string | null = null;
  let deviceRowId: string | null = null;
  const archiveIds: string[] = [];
  const DEV = `${STAMP}-DEV`;

  try {
    const customer = await prisma.customer.create({
      data: { code: STAMP, name: `TEST-AKT MÜŞTERİ ${process.pid}` }, select: { id: true },
    });
    customerId = customer.id;
    const mkRoll = async (barcode: string | null) => {
      const r = await prisma.roll.create({
        data: {
          barcode, itemId: item.id, colorId: null, width: 150, initialQty: 50, currentQty: 50,
          status: RollStatus.WAREHOUSE, qualityGrade: (await firstGrade()).code, entrySource: RollEntrySource.SUPPLIER_RECEIPT,
        },
        select: { id: true },
      });
      rollIds.push(r.id);
      return r.id;
    };
    const B1 = `${STAMP}-R1`;
    const B2 = `${STAMP}-R2`;
    const roll1 = await mkRoll(B1);
    const roll2 = await mkRoll(B2);
    const roll3 = await mkRoll(null);
    const opened = await ship.openSack({ customerId });
    const sackId = (opened.data as { id: string }).id;
    sackIds.push(sackId);
    const sackNo = (await prisma.sack.findUnique({ where: { id: sackId }, select: { sackNo: true } }))!.sackNo!;
    const dev = await prisma.device.create({ data: { deviceId: DEV, name: `TEST-AKT Tablet ${process.pid}` }, select: { id: true } });
    deviceRowId = dev.id;

    // Sabit zamanlı audit satırları (sıralama ve cursor ölçülebilsin).
    const base = Date.now() - 60 * 60_000;
    const at = (sec: number) => new Date(base + sec * 1000);
    const log = (tableName: string, recordId: string, sec: number, newData: Record<string, unknown> = {}, deviceId: string | null = null) =>
      prisma.systemLog.create({
        data: { category: SystemLogCategory.DOMAIN, action: "UPDATE", tableName, recordId, newData: newData as never, deviceId, createdAt: at(sec) },
        select: { id: true },
      });
    await log("ROLL", roll1, 1);
    await log("ROLL", roll2, 2);
    await log("ROLL", roll1, 3);
    const lpRoll = await log("LABEL_PRINT_EVENT", roll1, 4,
      { rollId: roll1, barcode: B1, event: "LABEL_PRINTED", templateName: "Şablon A", peripheralName: "Yazıcı-1", targetSackId: sackId, variantMatch: "exact" });
    await log("ROLL", roll2, 5);
    await log("ROLL", roll1, 6, { kind: "WEIGH", weightKg: 41.2, source: "SCALE" }, DEV);
    await log("LABEL_PRINT_EVENT", sackId, 7, { kind: "SACK", sackNo }, DEV);
    await log("ROLL", GHOST, 8);

    // ── §3 Kayıt etiketleri ────────────────────────────────────────────────
    const lbl = await resolveRecordLabels([
      { tableName: "ROLL", recordId: roll1 },
      { tableName: "LABEL_PRINT_EVENT", recordId: roll1 },
      { tableName: "LABEL_PRINT_EVENT", recordId: sackId },
      { tableName: "SACK", recordId: sackId },
      { tableName: "ROLL", recordId: roll3 },
      { tableName: "ROLL", recordId: GHOST },
      { tableName: "CHEQUE", recordId: roll1 },
      { tableName: "ROLL", recordId: "AUTH" },
    ]);
    check("§3 top → barkod", lbl.get(recordKey("ROLL", roll1)) === B1, String(lbl.get(recordKey("ROLL", roll1))));
    check("§3 LABEL_PRINT_EVENT topta → barkod", lbl.get(recordKey("LABEL_PRINT_EVENT", roll1)) === B1);
    check("§3 LABEL_PRINT_EVENT çuvalda → çuval no", lbl.get(recordKey("LABEL_PRINT_EVENT", sackId)) === sackNo,
      String(lbl.get(recordKey("LABEL_PRINT_EVENT", sackId))));
    check("§3 SACK → çuval no", lbl.get(recordKey("SACK", sackId)) === sackNo);
    check("§3 barkodsuz top → 'barkodsuz top'", lbl.get(recordKey("ROLL", roll3)) === "barkodsuz top");
    check("§3 hayalet UUID → etiket yok", !lbl.has(recordKey("ROLL", GHOST)));
    check("§3 yasak tablo (CHEQUE) → etiket yok", !lbl.has(recordKey("CHEQUE", roll1)));

    // ── §4 Tablo başına tek sorgu ──────────────────────────────────────────
    const sqls: string[] = [];
    const counting: SqlRunner = async <T>(sql: Prisma.Sql) => {
      sqls.push(sql.sql);
      return prisma.$queryRaw<T[]>(sql);
    };
    const fifty = Array.from({ length: 50 }, (_, i) => ({ tableName: "ROLL", recordId: i % 3 === 0 ? roll1 : i % 3 === 1 ? roll2 : GHOST }));
    const l50 = await resolveRecordLabels(fifty, counting);
    check("§4 50 satırlık aynı tablolu sayfa → TEK sorgu", sqls.length === 1, `${sqls.length} sorgu`);
    check("§4 ... ve sonuç doğru", l50.get(recordKey("ROLL", roll2)) === B2);
    sqls.length = 0;
    await resolveRecordLabels([...fifty, ...fifty.map((r) => ({ ...r, tableName: "LABEL_PRINT_EVENT" })), { tableName: "SACK", recordId: sackId }], counting);
    check("§4 karışık sayfa → fiziksel tablo başına tek (rolls + sacks = 2)", sqls.length === 2, `${sqls.length} sorgu`);

    // ── §5 Şema ────────────────────────────────────────────────────────────
    const from = at(0).toISOString();
    const p1 = systemLogListQuerySchema.safeParse({ q: `  ${B1} `, deviceId: DEV, sort: "oldest", dateFrom: from });
    check("§5 q şemadan geçer (kırpılmış)", p1.success && p1.data.q === B1, p1.success ? String(p1.data.q) : JSON.stringify(p1.error.issues));
    check("§5 deviceId ve sort şemadan geçer", p1.success && p1.data.deviceId === DEV && p1.data.sort === "oldest");
    const p2 = systemLogListQuerySchema.safeParse({ deviceId: DEV });
    check("§5 tarihsiz cihaz filtresi reddedilir (Türkçe mesaj)",
      !p2.success && p2.error.issues.some((i) => i.path.join(".") === "dateFrom" && /tarih/i.test(i.message)));
    const p3 = systemLogListQuerySchema.safeParse({ sort: "user" });
    check("§5 tanınmayan sıralama reddedilir", !p3.success);
    const p4 = systemLogListQuerySchema.safeParse({ q: "   " });
    check("§5 boş q 'arama yok' sayılır", p4.success && p4.data.q === undefined);
    check("§5 65 karakterlik q reddedilir", !systemLogListQuerySchema.safeParse({ q: "x".repeat(65) }).success);

    // ── §6 Liste ───────────────────────────────────────────────────────────
    const s1 = asList(await SystemLogService.list({ q: B1, limit: 2 }));
    check("§6 q=barkod → eslesen tek kayıt, etiket = barkod",
      s1.arama?.eslesen.length === 1 && s1.arama.eslesen[0]!.label === B1 && s1.arama.eslesen[0]!.tableName === "ROLL",
      JSON.stringify(s1.arama));
    check("§6 1. sayfa yalnız o top", s1.data.length === 2 && s1.data.every((r) => r.recordId === roll1));
    check("§6 1. sayfa en yeni önce", s1.data[0]!.createdAt.getTime() >= s1.data[1]!.createdAt.getTime());
    const s2 = asList(await SystemLogService.list({ q: B1, limit: 2, cursor: s1.pagination.nextCursor ?? undefined }));
    check("§6 2. sayfa da yalnız o top (cursor süzgeci atlamaz)",
      s2.data.length === 2 && s2.data.every((r) => r.recordId === roll1),
      s2.data.map((r) => r.recordId === roll1 ? "r1" : r.recordId).join(","));
    const allNewest = [...s1.data, ...s2.data];
    check("§6 toplam 4 satır (3 ROLL + 1 LABEL_PRINT_EVENT)", allNewest.length === 4 && !s2.pagination.hasMore,
      `${allNewest.length} satır`);
    check("§6 recordLabel her satırda barkod", allNewest.every((r) => r.recordLabel === B1));

    const lower = asList(await SystemLogService.list({ q: B1.toLowerCase(), limit: 10 }));
    check("§6 küçük harfle yazılan barkod da bulunur (ASCII büyütme)", lower.data.length === 4);

    const none = asList(await SystemLogService.list({ q: `${STAMP}-YOK`, limit: 10 }));
    check("§6 bilinmeyen q → boş liste + eslesen:[]", none.data.length === 0 && Array.isArray(none.arama?.eslesen) && none.arama!.eslesen.length === 0);

    const qDate = asList(await SystemLogService.list({ q: B1, dateFrom: at(3.5).toISOString(), limit: 10 }));
    check("§6 q + tarih AND", qDate.data.length === 2 && qDate.data.every((r) => r.recordId === roll1),
      `${qDate.data.length} satır`);

    const qSack = asList(await SystemLogService.list({ q: sackNo, limit: 10 }));
    check("§6 q=çuval no → yalnız o çuvalın satırları", qSack.data.length >= 1 && qSack.data.every((r) => r.recordId === sackId),
      `${qSack.data.length} satır`);

    const qUuid = asList(await SystemLogService.list({ q: roll2, limit: 10 }));
    check("§6 q=UUID → o kimliğin satırları", qUuid.data.length === 2 && qUuid.data.every((r) => r.recordId === roll2));

    const byDev = asList(await SystemLogService.list({ deviceId: DEV, dateFrom: at(0).toISOString(), limit: 10 }));
    check("§6 deviceId süzgeci", byDev.data.length === 2, `${byDev.data.length} satır`);
    check("§6 deviceName = cihaz adı", byDev.data.every((r) => r.deviceName === `TEST-AKT Tablet ${process.pid}`));

    const o1 = asList(await SystemLogService.list({ q: B1, limit: 2, sort: "oldest" }));
    const o2 = asList(await SystemLogService.list({ q: B1, limit: 2, sort: "oldest", cursor: o1.pagination.nextCursor ?? undefined }));
    const allOldest = [...o1.data, ...o2.data];
    check("§6 sort=oldest iki sayfada en eski → en yeni, kayıpsız ve tekrarsız",
      allOldest.length === 4 && new Set(allOldest.map((r) => r.id)).size === 4 &&
      allOldest.every((r, i) => i === 0 || r.createdAt.getTime() >= allOldest[i - 1]!.createdAt.getTime()),
      allOldest.map((r) => r.createdAt.toISOString().slice(17, 23)).join(","));
    check("§6 oldest = newest'in tersi", allOldest.map((r) => r.id).join() === [...allNewest].reverse().map((r) => r.id).join());

    const lpRow = allNewest.find((r) => r.id === lpRoll.id);
    check("§6 özet: event + şablon + yazıcı adı",
      lpRow?.ozet.event === "LABEL_PRINTED" && lpRow.ozet.templateName === "Şablon A" && lpRow.ozet.peripheralName === "Yazıcı-1",
      JSON.stringify(lpRow?.ozet));
    check("§6 özet sabit anahtar alt kümesi (targetSackId/variantMatch YOK)",
      lpRow !== undefined && !("targetSackId" in lpRow.ozet) && !("variantMatch" in lpRow.ozet));
    check("§6 liste ham oldData/newData DÖNDÜRMEZ", allNewest.every((r) => r.oldData === undefined && r.newData === undefined));
    const weigh = allNewest.find((r) => r.ozet.kind === "WEIGH");
    check("§6 özet: tartı kg + kaynak", weigh?.ozet.weightKg === 41.2 && weigh.ozet.source === "SCALE", JSON.stringify(weigh?.ozet));

    // Çuval notu — gerçek servis: eski not audit yüküne yazılıyor mu?
    await ship.setSackNotes(sackId, "ilk not", undefined);
    await ship.setSackNotes(sackId, "ikinci not", undefined);
    await ship.setSackNotes(sackId, null, undefined);
    const notes = asList(await SystemLogService.list({ tableName: "SACK", recordId: sackId, limit: 10 }))
      .data.filter((r) => r.ozet.kind === "SACK_NOTES");
    const [silindi, ikinci, ilk] = notes;
    check("§6 çuval notu: 3 satır", notes.length === 3, `${notes.length}`);
    check("§6 çuval notu: eski → yeni (oldNotes)", ikinci?.ozet.notes === "ikinci not" && ikinci.ozet.oldNotes === "ilk not",
      JSON.stringify(ikinci?.ozet));
    check("§6 çuval notu silindi: notes null taşınır, eski not var",
      silindi !== undefined && "notes" in silindi.ozet && silindi.ozet.notes === null && silindi.ozet.oldNotes === "ikinci not",
      JSON.stringify(silindi?.ozet));
    check("§6 ilk not: eski not boştu (null) ama anahtar var", ilk !== undefined && "oldNotes" in ilk.ozet && ilk.ozet.oldNotes === null,
      JSON.stringify(ilk?.ozet));
    check("§6 changes etiketli dizi listede (notes alanı)",
      Array.isArray(ikinci?.changes) && ikinci!.changes!.some((c) => c.field === "notes" && c.old === "ilk not" && c.new === "ikinci not"));

    // Arşiv paritesi
    const arch = await prisma.systemLogArchive.create({
      data: {
        id: "1a2b3c4d-0000-4000-8000-" + String(process.pid).padStart(12, "0").slice(-12),
        category: SystemLogCategory.DOMAIN, action: "UPDATE", tableName: "ROLL", recordId: roll1,
        newData: { kind: "WEIGH", weightKg: 12 } as never, deviceId: DEV, createdAt: at(9), updatedAt: at(9),
      },
      select: { id: true },
    });
    archiveIds.push(arch.id);
    const a1 = asList(await SystemLogService.listArchive({ q: B1, limit: 10 }));
    check("§6 arşiv: q süzer + recordLabel + deviceName + özet",
      a1.data.length === 1 && a1.data[0]!.recordLabel === B1 && a1.data[0]!.deviceName === `TEST-AKT Tablet ${process.pid}` &&
      a1.data[0]!.ozet.weightKg === 12 && a1.arama?.eslesen[0]?.label === B1,
      JSON.stringify(a1.data[0] ?? null));
    const a2 = asList(await SystemLogService.listArchive({ q: `${STAMP}-YOK` }));
    check("§6 arşiv: bilinmeyen q → boş + eslesen:[]", a2.data.length === 0 && a2.arama?.eslesen.length === 0);

    // ── §7 Ayrıntı ─────────────────────────────────────────────────────────
    const det = (await SystemLogService.findById(lpRoll.id)).data as unknown as {
      recordLabel: string | null; refLabels: Record<string, string>; deviceName: string | null;
    };
    check("§7 ayrıntı recordLabel", det.recordLabel === B1);
    check("§7 ayrıntı refLabels: rollId → barkod, targetSackId → çuval no",
      det.refLabels[roll1] === B1 && det.refLabels[sackId] === sackNo, JSON.stringify(det.refLabels));
    const adet = (await SystemLogService.findArchiveById(arch.id)).data as unknown as { recordLabel: string | null; deviceName: string | null };
    check("§7 arşiv ayrıntısı recordLabel + deviceName", adet.recordLabel === B1 && adet.deviceName === `TEST-AKT Tablet ${process.pid}`);

    // ── §8 Audit yükü: yazıcı adı ──────────────────────────────────────────
    const per = await prisma.peripheralDevice.create({
      data: { code: STAMP, name: `TEST-AKT Yazıcı ${process.pid}`, kind: "LABEL_PRINTER", connectionType: "USB" },
      select: { id: true },
    });
    peripheralId = per.id;
    await labels.recordPrintEvent(roll2, undefined, { peripheralId: per.id, stock: true });
    const printed = await prisma.systemLog.findFirst({
      where: { tableName: "LABEL_PRINT_EVENT", recordId: roll2 }, orderBy: { createdAt: "desc" }, select: { newData: true },
    });
    const nd = (printed?.newData ?? {}) as Record<string, unknown>;
    check("§8 etiket basım izinde peripheralName = yazıcı adı", nd.peripheralName === `TEST-AKT Yazıcı ${process.pid}`, JSON.stringify(nd));

    // ── §9 Cihaz ucu ───────────────────────────────────────────────────────
    const devs = await SystemLogService.listDevices();
    check("§9 listDevices cihazı adıyla döndürür", devs.some((d) => d.deviceId === DEV && d.name === `TEST-AKT Tablet ${process.pid}`));
    const routesSrc = fs.readFileSync(path.join(__dirname, "../src/routes/admin.routes.ts"), "utf8");
    const iDev = routesSrc.indexOf('"/system-logs/devices"');
    const iId = routesSrc.indexOf('"/system-logs/:id"');
    check("§9 /system-logs/devices rotası /:id'den ÖNCE", iDev > 0 && iId > 0 && iDev < iId);
  } finally {
    const fixtureRecordIds = [...rollIds, ...sackIds, GHOST];
    await prisma.systemLog.deleteMany({ where: { recordId: { in: fixtureRecordIds } } }).catch(() => {});
    await prisma.systemLog.deleteMany({ where: { deviceId: DEV } }).catch(() => {});
    if (archiveIds.length) await prisma.systemLogArchive.deleteMany({ where: { id: { in: archiveIds } } }).catch(() => {});
    if (sackIds.length) await prisma.sack.updateMany({ where: { id: { in: sackIds } }, data: { shipmentId: null, seq: null } }).catch(() => {});
    if (rollIds.length) await prisma.roll.updateMany({ where: { id: { in: rollIds } }, data: { sackId: null, shipmentId: null } }).catch(() => {});
    if (rollIds.length) await prisma.rollMovement.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
    if (rollIds.length) await prisma.rollOperation.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
    if (rollIds.length) await prisma.roll.deleteMany({ where: { id: { in: rollIds } } }).catch((e) => console.error("temizlik roll:", e));
    if (sackIds.length) await prisma.sack.deleteMany({ where: { id: { in: sackIds } } }).catch((e) => console.error("temizlik sack:", e));
    if (peripheralId) await prisma.peripheralDevice.delete({ where: { id: peripheralId } }).catch(() => {});
    if (deviceRowId) await prisma.device.delete({ where: { id: deviceRowId } }).catch(() => {});
    if (customerId) await prisma.customer.deleteMany({ where: { id: customerId } }).catch(() => {});
    await prisma.systemLog.deleteMany({ where: { recordId: item.id } }).catch(() => {});
    await prisma.item.deleteMany({ where: { id: item.id } }).catch((e) => console.error("temizlik item:", e));
  }

  console.log(`=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
