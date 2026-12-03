// =============================================================================
// BEKÇİ — HER KALEM AYRI SİPARİŞ: patron gelen kutusu + Excel içe aktarma (`order.oneLinePerOrder`, 2026-12-03)
// =============================================================================
// ÖLÇTÜĞÜ (servis + prisma GERÇEK; bulut ağı yok):
//  §1 bayrak KAPALI (varsayılan): 3 kalemli telefon mesajı → TEK sipariş, 3 kalem, makbuz bugünkü (varlikId = sipariş,
//     belgeNo = numara, fabrika-içi `siparisIdleri` YOK), clientToken = mesajId.
//  §2 bayrak AÇIK: aynı mesaj → 3 sipariş × 1 kalem; başlık (müşteri · döviz · termin · yön) ve kalem alanları
//     kapalı yolun satırıyla alan alan aynı; numara sırası = kalem sırası; token'lar ilk = mesajId, sonrakiler
//     deterministik UUID; makbuz TEK, sonuç tel şemasına (`InboxOutcomeSchema`) uyar: varlikId = ilk sipariş,
//     belgeNo = virgüllü numaralar, mesaj okunur özet; `siparisIdleri` buluta gitmez.
//  §3 tekrar: aynı mesaj (bayrak açık ya da sonradan kapatılmış) → AYNI sonuç, sipariş/makbuz sayısı değişmez.
//  §4 ret: 3. kalemde pasif renk → REDDEDILDI + neden; HİÇBİR kalemin siparişi doğmaz (hepsi ya da hiçbiri).
//  §5 atomiklik: siparişler yazıldıktan SONRA makbuz düşer → hiçbir sipariş/kalem kalmaz, numara boşluğu yok.
//  §6 uzun mesaj (8 kalem): belgeNo ≤ 60 ("ilk … son (8 sipariş)"), şemaya uyar; `splitDocNo` üç kademesi saf.
//  §7 bayrak açık + TEK kalem → bugünkü yol (clientToken = mesajId, belgeNo = numara, `siparisIdleri` yok).
//  §8 bildirim yazarı: bölünmüş 2. siparişin `yeni-siparis` olayının yazarı telefon hesabıdır (makbuzun
//     `siparisIdleri`nden), alıcılar arasında değildir; ilk sipariş eski yoldan çözülür.
//  §9 Excel: bayrak KAPALI → aynı referanslı 3 satır TEK sipariş (önizleme 1 kayıt); AÇIK → 3 ayrı sipariş
//     (önizleme 3 kayıt + "3 satır → 3 kayıt" uyarısı), uygulama 3 sipariş × 1 kalem açar.
//  §10 Excel AÇIK, başlık devri (inceleme 2026-12-03): başlık (müşteri · şube · sipariş tarihi · termin · para birimi)
//     yalnız ilk satırda → 3 sipariş, hepsi aynı başlık; dolu+farklı müşteri/para birimi → satır hatası "Aynı referansta
//     farklı …", uygulama reddedilir (başka müşteriye sipariş açılmaz); harf farkı çelişki değil; KAPALI → bugünkü
//     davranış (çelişki hata değil "yok sayıldı" uyarısı).
//
// DB: oturumun `_test` veritabanı (koşucu kapısı). Fixture `TEST-TKA` damgalı, `finally`de FK sırasıyla silinir;
// bayrak ayarı koşum öncesi değerine döner.
//
// NEGATİF SONDA (2026-12-03, dördü de kırmızı verdi, geri alındı; 39 kontrol):
//   · bölme dalı devre dışı (`kalemler.length > 1 &&` → `false &&`) → §2 ×6 · §3 · §5 · §6 ×2 ✗ (11 + çöküş)
//   · bölünmüş siparişler makbuz tx'inin DIŞINDA yazıldı (`insertInboxOrderTx(prisma, …)`) → §5 ×3 ✗ (siparişler kaldı, numara boşluğu)
//   · üreticinin `siparisIdleri` geri düşüşü kaldırıldı → §8 ✗ (yazar null · "Sistem")
//   · motor `splitGroups`u yok saydı (`split = false`) → §9 açık ×3 ✗
//   · (§10, 2026-12-03) başlık devri kapatıldı (`inheritSplitHeader` çağrılmadı) → §10 önizleme ✗ + uygulama çöküşü
//   · (§10) çelişki hatası kapatıldı → §10 ×3 ✗ (farklı müşteri / para birimi hatasız, cari2'ye sipariş YAZILDI)
// =============================================================================
import { randomBytes, randomUUID } from "node:crypto";
import * as bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import prisma from "../src/lib/prisma";
import { customerService } from "../src/routes/customer.routes";
import { InboxOutcomeSchema, type InboxOutcome } from "../src/cloud-sync/wire";
import { reconcilePermissionCatalog } from "../src/jobs/permission-catalog.job";
import { processInboxMessage, splitDocNo, type ClaimedMessage } from "../src/services/patron-inbox/inbox.service";
import { inboxLineToken } from "../src/services/patron-inbox/order-create";
import { SPLIT_ORDER_IDS_KEY } from "../src/services/patron-inbox/receipt-keys";
import { ensurePatronCloudUser, readPatronCloudUserId } from "../src/services/patron-cloud-user.service";
import { PATRON_CLOUD_USER_SETTING_KEY } from "../src/constants/reserved-settings";
import { SETTING_KEYS, readOrderOneLinePerOrder } from "../src/services/system-setting.service";
import { produceNotification } from "../src/services/notifications/producer";
import { ImportService } from "../src/services/import/import.service";
import type { ImportRowInput } from "../src/services/import/import.types";
import { ensureTestAdmin } from "./fixture-test-user";
import { PASSWORD_POLICY_VERSION } from "../src/services/helpers/password-policy.helper";
import { cleanupTestCustomers } from "./fixture-customer-cleanup";

let pass = 0, fail = 0;
function check(l: string, ok: boolean, x = ""): void {
  if (ok) { pass++; console.log(`  ✓ ${l}${x ? ` — ${x}` : ""}`); }
  else { fail++; console.log(`  ✗ FAIL: ${l}${x ? ` — ${x}` : ""}`); }
}

const STAMP = "TEST-TKA";
const letters = (n: number): string => Array.from(randomBytes(n), (b) => "BCDFGHJKLMNPRSTVYZ"[b % 18]).join("");
const seqOf = (n: string): number => Number(/(\d+)$/.exec(n)?.[1] ?? NaN);
const FLAG = SETTING_KEYS.ORDER_ONE_LINE_PER_ORDER;

const messageIds: string[] = [];
const orderIds = new Set<string>();
const customerIds = new Set<string>();
const itemIds: string[] = [];
const colorIds: string[] = [];
const authorUserIds: string[] = [];
const importRunIds: string[] = [];
const branchIds: string[] = [];

async function setFlag(on: boolean): Promise<void> {
  await prisma.systemSetting.upsert({ where: { key: FLAG }, update: { value: on }, create: { key: FLAG, value: on } });
}

function scalarFields(model: string): string[] {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model);
  return (m?.fields ?? []).filter((f) => f.kind === "scalar" || f.kind === "enum").map((f) => f.name);
}
function canon(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Prisma.Decimal) return v.toString();
  return JSON.stringify(v ?? null);
}
function diffRows(a: Record<string, unknown>, b: Record<string, unknown>, model: string, declared: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const f of scalarFields(model)) {
    if (declared.has(f)) continue;
    if (canon(a[f]) !== canon(b[f])) out.push(`${f}: ${canon(a[f])} ≠ ${canon(b[f])}`);
  }
  return out;
}
const sameOutcome = (a: InboxOutcome | null, b: InboxOutcome | null): boolean => JSON.stringify(a) === JSON.stringify(b);

async function main(): Promise<void> {
  const flagBefore = await prisma.systemSetting.findUnique({ where: { key: FLAG } });
  const preexistingTech = await readPatronCloudUserId();
  let createdTech: string | null = null;
  try {
    const admin = await ensureTestAdmin();
    await reconcilePermissionCatalog();
    const tech = await ensurePatronCloudUser();
    if (!tech.ok) throw new Error("teknik kullanıcı hazırlanamadı");
    const actor = tech.userId;
    if (!preexistingTech && tech.created) createdTech = actor;

    const author = await prisma.user.create({
      data: { username: `${STAMP}-yazar-${randomBytes(3).toString("hex")}`, fullName: `${STAMP} yazar`, passwordHash: await bcrypt.hash(`TKA-${randomUUID()}`, 10), passwordPolicyVersion: PASSWORD_POLICY_VERSION },
      select: { id: true },
    });
    authorUserIds.push(author.id);
    for (const code of ["patron:giris", "order:write", "order:read", "customer:write"]) {
      const p = await prisma.permission.findUnique({ where: { code }, select: { id: true } });
      if (!p) throw new Error(`izin yok: ${code}`);
      await prisma.userPermission.create({ data: { userId: author.id, permissionId: p.id } });
    }
    const msg = (govde: unknown, over: Partial<ClaimedMessage> = {}): ClaimedMessage => {
      const m: ClaimedMessage = { mesajId: randomUUID(), tur: "SIPARIS", govde, hesapId: author.id, hesapAdi: `${STAMP} Patron`, olusturulma: new Date().toISOString(), ...over };
      messageIds.push(m.mesajId);
      return m;
    };

    const mkItem = async (tag: string): Promise<{ id: string; code: string }> => {
      const code = `${STAMP}-${letters(6)}`;
      const it = await prisma.item.create({ data: { code, name: `${STAMP} ${tag} ${letters(6)}`, itemType: "FABRIC", unit: "MT" }, select: { id: true } });
      itemIds.push(it.id);
      return { id: it.id, code };
    };
    const mkColor = async (tag: string, isActive = true): Promise<string> => {
      const c = await prisma.color.create({ data: { code: `${STAMP}-${letters(6)}`, name: `${STAMP} ${tag} ${letters(6)}`, isActive }, select: { id: true } });
      colorIds.push(c.id);
      return c.id;
    };
    const itemA = await mkItem("Kumaş A");
    const itemB = await mkItem("Kumaş B");
    const itemC = await mkItem("Kumaş C");
    const colorA = await mkColor("Renk A");
    const colorPassive = await mkColor("Pasif", false);
    const custRes = await customerService.create({ name: `${STAMP} Cari ${letters(10)}`, isCustomerRole: true }, admin.id);
    const cust = String((custRes.data as { id: string }).id);
    customerIds.add(cust);
    const custCode = (await prisma.customer.findUniqueOrThrow({ where: { id: cust }, select: { code: true } })).code ?? "";
    const termin = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const lines3 = [
      { urunId: itemA.id, renkId: colorA, miktar: "12.5", en: "150", musteriUrunAdi: `${STAMP} müşteri adı` },
      { urunId: itemB.id, miktar: "40", birim: "KG" },
      { urunId: itemC.id, miktar: "7" },
    ];
    const wire = (kalemler: unknown[] = lines3): Record<string, unknown> => ({ cariKartId: cust, doviz: "TRY", termin, kalemler });
    const track = (o: InboxOutcome | null): void => { if (o?.varlikId) orderIds.add(o.varlikId); };
    const ordersOf = async (mesajId: string, n: number) => {
      const tokens = Array.from({ length: n }, (_, i) => inboxLineToken(mesajId, i));
      const rows = await prisma.order.findMany({ where: { clientToken: { in: tokens } }, include: { lines: true } });
      for (const r of rows) orderIds.add(r.id);
      return rows.sort((a, b) => tokens.indexOf(a.clientToken!) - tokens.indexOf(b.clientToken!));
    };

    // ── §1 bayrak KAPALI ─────────────────────────────────────────────────────
    console.log("\n§1 bayrak KAPALI: 3 kalemli mesaj → tek sipariş, bugünkü makbuz");
    await prisma.systemSetting.deleteMany({ where: { key: FLAG } });
    check("varsayılan: kayıt yokken bayrak KAPALI", (await readOrderOneLinePerOrder()) === false);
    const m1 = msg(wire());
    const o1 = await processInboxMessage(m1, actor);
    track(o1);
    const off = await prisma.order.findMany({ where: { clientToken: m1.mesajId }, include: { lines: { orderBy: { createdAt: "asc" } } } });
    const r1 = await prisma.cloudInboxReceipt.findUnique({ where: { messageId: m1.mesajId } });
    check("⭐ tek sipariş, 3 kalem, clientToken = mesajId", off.length === 1 && off[0]!.lines.length === 3, `${off.length}/${off[0]?.lines.length}`);
    check("makbuz bugünkü: varlikId = sipariş, belgeNo = numara", o1?.durum === "ISLENDI" && o1.varlikId === off[0]?.id && o1.belgeNo === off[0]?.orderNumber, JSON.stringify(o1));
    check("fabrika-içi `siparisIdleri` YOK", !!r1 && !(SPLIT_ORDER_IDS_KEY in ((r1.result ?? {}) as object)));
    check("mesaj bugünkü metin", o1?.mesaj === "Sipariş oluşturuldu", String(o1?.mesaj));

    // ── §2 bayrak AÇIK ───────────────────────────────────────────────────────
    console.log("\n§2 bayrak AÇIK: 3 kalem → 3 sipariş, tek makbuz, sözleşme sabit");
    await setFlag(true);
    const m2 = msg(wire());
    const o2 = await processInboxMessage(m2, actor);
    track(o2);
    const on = await ordersOf(m2.mesajId, 3);
    const r2 = await prisma.cloudInboxReceipt.findMany({ where: { messageId: m2.mesajId } });
    check("⭐ 3 sipariş × 1 kalem", on.length === 3 && on.every((o) => o.lines.length === 1), on.map((o) => o.lines.length).join(","));
    check("⭐ token: ilk = mesajId, sonrakiler deterministik ve farklı UUID", on[0]?.clientToken === m2.mesajId && new Set(on.map((o) => o.clientToken)).size === 3 &&
      inboxLineToken(m2.mesajId, 2) === inboxLineToken(m2.mesajId, 2) && /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(inboxLineToken(m2.mesajId, 1)));
    check("kalem sırası korunur (ürün A, B, C)", on.map((o) => o.lines[0]!.itemId).join() === [itemA.id, itemB.id, itemC.id].join());
    check("numara sırası = kalem sırası (ardışık)", on.length === 3 && seqOf(on[1]!.orderNumber) === seqOf(on[0]!.orderNumber) + 1 && seqOf(on[2]!.orderNumber) === seqOf(on[1]!.orderNumber) + 1, on.map((o) => o.orderNumber).join(","));
    const hdrDiffs = on.flatMap((o) => diffRows(off[0]! as unknown as Record<string, unknown>, o as unknown as Record<string, unknown>, "Order", new Set(["id", "orderNumber", "clientToken", "createdAt", "updatedAt", "orderDate"])));
    check("⭐ başlık alan alan kapalı yolla aynı (müşteri · döviz · termin · yön · durum · künye; orderDate = DB doğuş anı)", hdrDiffs.length === 0 && on.every((o) => Math.abs(o.orderDate.getTime() - off[0]!.orderDate.getTime()) < 120_000), hdrDiffs.slice(0, 4).join(" | "));
    const lineDiffs = on.flatMap((o, i) => diffRows(off[0]!.lines[i]! as unknown as Record<string, unknown>, o.lines[0]! as unknown as Record<string, unknown>, "OrderLine", new Set(["id", "orderId", "createdAt", "updatedAt"])));
    check("⭐ her kalem kapalı yolun aynı kalemiyle alan alan aynı", lineDiffs.length === 0, lineDiffs.slice(0, 4).join(" | "));
    check("⭐ TEK makbuz", r2.length === 1);
    const parsed2 = InboxOutcomeSchema.safeParse(o2);
    check("⭐ sonuç tel şemasına uyar (alan eklenmedi)", parsed2.success && Object.keys(o2 ?? {}).sort().join() === "belgeNo,durum,kod,mesaj,mesajId,varlikId", Object.keys(o2 ?? {}).join(","));
    check("varlikId = ilk sipariş · belgeNo = virgüllü numaralar", o2?.varlikId === on[0]?.id && o2?.belgeNo === on.map((o) => o.orderNumber).join(", "), String(o2?.belgeNo));
    check("mesaj okunur özet (3 sipariş + numaralar)", !!o2?.mesaj && o2.mesaj.includes("3 sipariş") && on.every((o) => o2.mesaj!.includes(o.orderNumber)), String(o2?.mesaj));
    const ids2 = ((r2[0]?.result ?? {}) as Record<string, unknown>)[SPLIT_ORDER_IDS_KEY];
    check("fabrika-içi sonuç bütün kimlikleri kalem sırasıyla taşır", JSON.stringify(ids2) === JSON.stringify(on.map((o) => o.id)));

    // ── §3 tekrar ────────────────────────────────────────────────────────────
    console.log("\n§3 tekrar: aynı sonuç, yeni kayıt yok");
    const o3a = await processInboxMessage(m2, actor);
    await setFlag(false);
    const o3b = await processInboxMessage(m2, actor);
    await setFlag(true);
    check("⭐ tekrar (bayrak açık) → aynı makbuz", sameOutcome(o2, o3a), JSON.stringify(o3a));
    check("⭐ tekrar (bayrak sonradan KAPALI) → yine aynı makbuz", sameOutcome(o2, o3b), JSON.stringify(o3b));
    check("⭐ sipariş 3, makbuz 1 kaldı", (await ordersOf(m2.mesajId, 3)).length === 3 && (await prisma.cloudInboxReceipt.count({ where: { messageId: m2.mesajId } })) === 1);

    // ── §4 ret ───────────────────────────────────────────────────────────────
    console.log("\n§4 bir kalem kusurlu → hiçbiri yazılmaz, neden döner");
    const m4 = msg(wire([lines3[0], lines3[1], { urunId: itemC.id, renkId: colorPassive, miktar: "3" }]));
    const o4 = await processInboxMessage(m4, actor);
    check("⭐ REDDEDILDI + okunur neden", o4?.durum === "REDDEDILDI" && !!o4.kod && !!o4.mesaj, `${o4?.kod}: ${o4?.mesaj}`);
    check("⭐ HİÇBİR kalemin siparişi doğmadı", (await ordersOf(m4.mesajId, 3)).length === 0);
    const m4b = msg(wire([lines3[0], { urunId: itemB.id, miktar: "0" }, lines3[2]]));
    const o4b = await processInboxMessage(m4b, actor);
    check("miktar 0 (2. kalem) → ret, neden kalem numarasını söyler, sipariş yok", o4b?.durum === "REDDEDILDI" && /#2/.test(o4b.mesaj ?? "") && (await ordersOf(m4b.mesajId, 3)).length === 0, String(o4b?.mesaj));

    // ── §5 atomiklik ─────────────────────────────────────────────────────────
    console.log("\n§5 makbuz düşerse bütün bölünmüş siparişler geri alınır");
    const g1 = await processInboxMessage(msg(wire()), actor);
    track(g1);
    const g1n = (g1?.belgeNo ?? "").split(", ");
    const mBad = msg(wire(), { hesapAdi: `${STAMP} \u0000 bozuk` });
    const gx = await processInboxMessage(mBad, actor);
    const g2 = await processInboxMessage(msg(wire()), actor);
    track(g2);
    check("⭐ makbuz yazılamadı → belirsiz (null), 3 token'ın hiçbirinde sipariş yok", gx === null && (await ordersOf(mBad.mesajId, 3)).length === 0, JSON.stringify(gx));
    check("geri alınan tx kalem bırakmadı", (await prisma.orderLine.count({ where: { order: { clientToken: { in: [0, 1, 2].map((i) => inboxLineToken(mBad.mesajId, i)) } } } })) === 0);
    check("⭐ numara boşluğu yok (önceki son + 1 = sonraki ilk)", g1n.length === 3 && !!g2?.belgeNo && seqOf(g2.belgeNo.split(", ")[0]!) === seqOf(g1n[2]!) + 1, `${g1?.belgeNo} → ${g2?.belgeNo}`);
    for (const m of messageIds) for (const o of await ordersOf(m, 8)) orderIds.add(o.id);

    // ── §6 uzun mesaj ────────────────────────────────────────────────────────
    console.log("\n§6 8 kalem: belgeNo 60 sınırına sığar");
    const m6 = msg(wire(Array.from({ length: 8 }, (_, i) => ({ urunId: [itemA.id, itemB.id, itemC.id][i % 3]!, miktar: String(i + 1) }))));
    const o6 = await processInboxMessage(m6, actor);
    track(o6);
    const on6 = await ordersOf(m6.mesajId, 8);
    check("⭐ 8 sipariş", on6.length === 8, `${on6.length}`);
    check("⭐ belgeNo ≤ 60 ve 'ilk … son (8 sipariş)'", !!o6?.belgeNo && o6.belgeNo.length <= 60 && o6.belgeNo === `${on6[0]?.orderNumber} … ${on6[7]?.orderNumber} (8 sipariş)`, String(o6?.belgeNo));
    check("sonuç tel şemasına uyar", InboxOutcomeSchema.safeParse(o6).success);
    const long = "SIPARIS-NUMARASI-COK-UZUN-0000000001";
    check("splitDocNo: sığan liste tam", splitDocNo(["A1", "A2"]) === "A1, A2");
    check("splitDocNo: aralık da sığmazsa 'ilk +N-1', ≤ 60", splitDocNo([long, long.replace(/1$/, "2"), long.replace(/1$/, "3")]) === `${long} +2` && splitDocNo([long.repeat(3), long]).length === 60);

    // ── §7 tek kalem ─────────────────────────────────────────────────────────
    console.log("\n§7 bayrak açık + tek kalem → bugünkü yol");
    const m7 = msg(wire([lines3[0]]));
    const o7 = await processInboxMessage(m7, actor);
    track(o7);
    const r7 = await prisma.cloudInboxReceipt.findUnique({ where: { messageId: m7.mesajId } });
    const one = await prisma.order.findMany({ where: { clientToken: m7.mesajId }, select: { id: true, orderNumber: true } });
    check("⭐ tek sipariş, clientToken = mesajId, belgeNo = numara, `siparisIdleri` yok", one.length === 1 && o7?.belgeNo === one[0]?.orderNumber && o7?.mesaj === "Sipariş oluşturuldu" && !(SPLIT_ORDER_IDS_KEY in ((r7?.result ?? {}) as object)), JSON.stringify(o7));

    // ── §8 bildirim yazarı ───────────────────────────────────────────────────
    console.log("\n§8 bölünmüş siparişin bildirim yazarı telefon hesabı");
    const p1 = await produceNotification("yeni-siparis", on[0]!.id, actor);
    const p2 = await produceNotification("yeni-siparis", on[1]!.id, actor);
    const ev2 = await prisma.notificationEvent.findUnique({ where: { kind_entityId: { kind: "yeni-siparis", entityId: on[1]!.id } }, select: { authorName: true } });
    check("ilk sipariş: yazar telefon hesabı (makbuz entityId)", p1?.authorUserId === author.id, String(p1?.authorUserId));
    check("⭐ 2. sipariş: yazar telefon hesabı (makbuzun `siparisIdleri`)", p2?.authorUserId === author.id && ev2?.authorName === `${STAMP} yazar`, `${p2?.authorUserId} · ${ev2?.authorName}`);
    check("⭐ yazar kendi siparişinin alıcısı değil", !!p2 && !p2.recipients.includes(author.id));

    // ── §9 Excel ─────────────────────────────────────────────────────────────
    console.log("\n§9 Excel: aynı referanslı satırlar — kapalı tek sipariş, açık her satır ayrı");
    const ref = `${STAMP}-REF-${letters(5)}`;
    const rows = [itemA, itemB, itemC].map((it, i) => ({ rowNo: i + 2, cells: { ref, customerCode: custCode, itemCode: it.code, quantity: String(10 + i) } }));
    await setFlag(false);
    const pvOff = await ImportService.preview("order", rows, {}, admin.id);
    check("⭐ kapalı: önizleme 1 kayıt (3 satır gruplandı)", pvOff.summary.total === 1 && pvOff.rows[0]?.rowNos?.length === 3, `${pvOff.summary.total}`);
    const apOff = await ImportService.apply("order", rows, {}, admin.id);
    if (apOff.runId) importRunIds.push(apOff.runId);
    const offIds = (apOff.rows ?? []).map((r) => r.targetId).filter((x): x is string => !!x);
    offIds.forEach((id) => orderIds.add(id));
    const offLines = await prisma.orderLine.count({ where: { orderId: { in: offIds } } });
    check("⭐ kapalı: 1 sipariş × 3 kalem", apOff.created === 1 && offIds.length === 1 && offLines === 3, `${apOff.created}/${offLines}`);
    await setFlag(true);
    const pvOn = await ImportService.preview("order", rows, {}, admin.id);
    check("⭐ açık: önizleme 3 kayıt (12 satır → 12 sipariş kuralı)", pvOn.summary.total === 3 && pvOn.rows.every((r) => r.action === "CREATE" && r.rowNos?.length === 1), `${pvOn.summary.total}`);
    check("açık: aynı referans uyarısı '3 satır → 3 kayıt'", pvOn.rows.every((r) => r.warnings.some((w) => w.message.includes("3 satır → 3 kayıt"))));
    const apOn = await ImportService.apply("order", rows, {}, admin.id);
    if (apOn.runId) importRunIds.push(apOn.runId);
    const onIds = (apOn.rows ?? []).map((r) => r.targetId).filter((x): x is string => !!x);
    onIds.forEach((id) => orderIds.add(id));
    const perOrder = await Promise.all(onIds.map((id) => prisma.orderLine.count({ where: { orderId: id } })));
    check("⭐ açık: 3 sipariş × 1 kalem", apOn.created === 3 && onIds.length === 3 && perOrder.every((n) => n === 1), `${apOn.created}/${perOrder.join(",")}`);

    // ── §10 Excel bölme: başlık devri ────────────────────────────────────────
    console.log("\n§10 Excel AÇIK: başlık yalnız ilk satırda → hepsi devralır; çelişkili başlık → satır hatası");
    const branch = await prisma.customerBranch.create({ data: { customerId: cust, name: `${STAMP} Şube ${letters(5)}` }, select: { id: true, name: true } });
    branchIds.push(branch.id);
    const cust2Res = await customerService.create({ name: `${STAMP} Cari2 ${letters(10)}`, isCustomerRole: true }, admin.id);
    const cust2 = String((cust2Res.data as { id: string }).id);
    customerIds.add(cust2);
    const custCode2 = (await prisma.customer.findUniqueOrThrow({ where: { id: cust2 }, select: { code: true } })).code ?? "";
    const ref10 = `${STAMP}-REF-${letters(5)}`;
    const head10 = { customerCode: custCode, branchName: branch.name, orderDate: "01.12.2026", deadline: "31.12.2026", currency: "USD" };
    const rows10 = [itemA, itemB, itemC].map((it, i) => ({
      rowNo: i + 2,
      cells: { ref: ref10, ...(i === 0 ? head10 : {}), itemCode: it.code, quantity: String(20 + i) },
    }));
    await setFlag(true);
    const pv10 = await ImportService.preview("order", rows10, {}, admin.id);
    check("⭐ önizleme: 3 kayıt, hiçbir satırda hata yok (müşteri zorunluluğu devirle karşılandı)", pv10.summary.total === 3 && pv10.rows.every((r) => r.errors.length === 0),
      JSON.stringify(pv10.rows.flatMap((r) => r.errors)).slice(0, 300));
    const ap10 = await ImportService.apply("order", rows10, {}, admin.id);
    if (ap10.runId) importRunIds.push(ap10.runId);
    const ids10 = (ap10.rows ?? []).map((r) => r.targetId).filter((x): x is string => !!x);
    ids10.forEach((id) => orderIds.add(id));
    const o10 = await prisma.order.findMany({ where: { id: { in: ids10 } }, select: { customerId: true, branchId: true, currency: true, deadline: true, orderDate: true } });
    const same = (f: (o: (typeof o10)[number]) => unknown): boolean => o10.length === 3 && new Set(o10.map((o) => canon(f(o)))).size === 1;
    check("⭐ 3 sipariş, hepsi aynı müşteri + şube", ap10.created === 3 && same((o) => o.customerId) && o10[0]?.customerId === cust && same((o) => o.branchId) && o10[0]?.branchId === branch.id,
      JSON.stringify(o10.map((o) => [o.customerId === cust, o.branchId === branch.id])));
    check("⭐ hepsi aynı para birimi (USD) + termin + sipariş tarihi", same((o) => o.currency) && o10[0]?.currency === "USD" && same((o) => o.deadline) && o10[0]?.deadline != null && same((o) => o.orderDate),
      JSON.stringify(o10.map((o) => [o.currency, o.deadline, o.orderDate])));

    const ref10b = `${STAMP}-REF-${letters(5)}`;
    const rows10b: ImportRowInput[] = [
      { rowNo: 2, cells: { ref: ref10b, customerCode: custCode, currency: "USD", itemCode: itemA.code, quantity: "5" } },
      { rowNo: 3, cells: { ref: ref10b, customerCode: custCode2, itemCode: itemB.code, quantity: "6" } },
      { rowNo: 4, cells: { ref: ref10b, customerCode: custCode.toLowerCase(), currency: "USD", itemCode: itemC.code, quantity: "7" } },
      { rowNo: 5, cells: { ref: ref10b, currency: "EUR", itemCode: itemC.code, quantity: "8" } },
    ];
    const pv10b = await ImportService.preview("order", rows10b, {}, admin.id);
    const errOf = (rowNo: number) => pv10b.rows.find((r) => r.rowNo === rowNo)?.errors ?? [];
    check("⭐ farklı müşteri → satır hatası 'Aynı referansta farklı Müşteri Kodu'", errOf(3).some((e) => e.column === "customerCode" && e.message.includes("Aynı referansta farklı Müşteri Kodu")),
      JSON.stringify(errOf(3)));
    check("farklı para birimi → satır hatası", errOf(5).some((e) => e.column === "currency" && e.message.includes("Aynı referansta farklı")), JSON.stringify(errOf(5)));
    check("ilk satır hatasız; aynı kod (harf farkı) çelişki sayılmaz", errOf(2).length === 0 && errOf(4).length === 0, JSON.stringify([errOf(2), errOf(4)]));
    const ap10b = await ImportService.apply("order", rows10b, {}, admin.id).then(
      (r) => {
        // Sonda/hata durumunda yazılanlar da temizliğe girsin (finally FK sırası).
        if (r.runId) importRunIds.push(r.runId);
        (r.rows ?? []).map((x) => x.targetId).filter((x): x is string => !!x).forEach((id) => orderIds.add(id));
        return "YAZILDI";
      },
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
    check("⭐ uygulama reddedildi, çelişkili satır başka müşteriye sessizce yazılmadı", ap10b.includes("satırda hata var") && (await prisma.order.count({ where: { customerId: cust2 } })) === 0, ap10b);

    await setFlag(false);
    const pv10off = await ImportService.preview("order", rows10b, {}, admin.id);
    check("⭐ kapalı: bugünkü davranış — 1 kayıt, çelişki HATA değil 'yok sayıldı' uyarısı", pv10off.summary.total === 1 && pv10off.rows[0]!.errors.length === 0 &&
      pv10off.rows[0]!.warnings.some((w) => w.column === "customerCode" && w.message.includes("yok sayıldı")) &&
      !pv10off.rows[0]!.errors.some((e) => e.message.includes("Aynı referansta")), JSON.stringify(pv10off.rows[0]?.errors));
  } finally {
    await temizlik(createdTech);
    if (flagBefore) await prisma.systemSetting.update({ where: { key: FLAG }, data: { value: flagBefore.value as Prisma.InputJsonValue } }).catch(() => undefined);
    else await prisma.systemSetting.deleteMany({ where: { key: FLAG } });
  }
}

async function temizlik(createdTechId: string | null): Promise<void> {
  const receipts = await prisma.cloudInboxReceipt.findMany({ where: { messageId: { in: messageIds } }, select: { entityId: true, result: true } });
  for (const r of receipts) {
    if (r.entityId) orderIds.add(r.entityId);
    const ids = ((r.result ?? {}) as Record<string, unknown>)[SPLIT_ORDER_IDS_KEY];
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") orderIds.add(id);
  }
  const tokens = messageIds.flatMap((m) => Array.from({ length: 8 }, (_, i) => inboxLineToken(m, i)));
  for (const o of await prisma.order.findMany({ where: { clientToken: { in: tokens } }, select: { id: true } })) orderIds.add(o.id);
  const ords = [...orderIds];
  const events = await prisma.notificationEvent.findMany({ where: { entityId: { in: ords } }, select: { id: true } });
  await prisma.notificationDelivery.deleteMany({ where: { eventId: { in: events.map((e) => e.id) } } });
  await prisma.notificationEvent.deleteMany({ where: { id: { in: events.map((e) => e.id) } } });
  await prisma.cloudInboxReceipt.deleteMany({ where: { messageId: { in: messageIds } } });
  await prisma.importRunLine.deleteMany({ where: { importRunId: { in: importRunIds } } });
  await prisma.importRun.deleteMany({ where: { id: { in: importRunIds } } });
  await prisma.orderLine.deleteMany({ where: { orderId: { in: ords } } });
  await prisma.order.deleteMany({ where: { id: { in: ords } } });
  const custs = [...customerIds];
  await prisma.customerItemAlias.deleteMany({ where: { customerId: { in: custs } } });
  await prisma.customerColorAlias.deleteMany({ where: { customerId: { in: custs } } });
  await prisma.customerBranch.deleteMany({ where: { id: { in: branchIds } } });
  await cleanupTestCustomers(custs);
  await prisma.item.deleteMany({ where: { id: { in: itemIds } } });
  await prisma.color.deleteMany({ where: { id: { in: colorIds } } });
  if (createdTechId) {
    await prisma.systemSetting.deleteMany({ where: { key: PATRON_CLOUD_USER_SETTING_KEY } });
    await prisma.user.update({ where: { id: createdTechId }, data: { username: `TEST-pb-${createdTechId.slice(0, 8)}`, isActive: false, deletedAt: new Date() } });
  }
  await prisma.userPermission.deleteMany({ where: { userId: { in: authorUserIds } } });
  for (const id of authorUserIds) await prisma.user.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } }).catch(() => undefined);
}

main()
  .catch((e: unknown) => { fail++; console.log(`  ✗ FAIL: beklenmeyen hata — ${e instanceof Error ? e.stack ?? e.message : String(e)}`); })
  .finally(() => {
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===\n`);
    process.exit(fail > 0 ? 1 : 0);
  });
