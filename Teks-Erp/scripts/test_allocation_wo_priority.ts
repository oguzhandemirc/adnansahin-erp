// =============================================================================
// Bekçi: SEVK TAHSİSİNDE İŞ EMRİ SİPARİŞİ ÖNCELİĞİ (`shipping.preferWorkOrderOrder`) — DB'SİZ
// Çalıştır: npx tsx scripts/run-all-tests.ts test_allocation_wo_priority
// =============================================================================
// Motor: `distributeSacksToLines` (saf). Bayrak KAPALI = bugünkü termin→tarih FIFO,
// çıktı bayt-bayt aynı; AÇIK = top önce ÜRETİLDİĞİ (iş emri) siparişin spec'i tutan
// kalemine, kalan metre FIFO'ya. Top↔sipariş bağı kurulmaz — öncelik çağıranın
// `RollSpec.preferredOrderIds` ile verdiği türetilmiş bilgidir.
//   §1 karakterizasyon: bayrak kapalıyken sabit girdi → sabit (elle yazılmış) çıktı;
//      `preferredOrderIds` dolu ama bayrak kapalı → dolu olmayanla BİREBİR (JSON)
//   §2 açık: iş emri siparişi eski FIFO siparişinden ÖNCE dolar (canlı vakanın ikizi)
//   §3 açık: iş emri siparişinin kapasitesi dolunca kalan FIFO'ya gider; toplam değişmez
//   §4 açık: seçili OLMAYAN iş emri siparişine yazılmaz (kalem verilmemiş → FIFO)
//   §5 açık: renk farklıysa öncelik uygulanmaz (kumaş+renk kesin)
//   §6 açık: öncelik ÇUVALLAR ARASI küreseldir (asıl toplar asıl siparişe)
//   §7 açık + fazla sevk: artan mal önce iş emri kalemine yığılır
//   §8 açık: aynı spec'te farklı siparişler için üretilmiş toplar ayrı kovadadır
//   §9 kaynak kapısı: `computeSackAllocations` bayrağı okur ve motora geçirir; onarım
//      önizlemesi aynı bayrakla aynı motoru çağırır (ayrışan yüzey yok)
// Gerekli mi: §2 doğduğu gün CANLI kusurun ikizidir (2026-12-03 ölçümü: SIP2610260001
// için üretilen 47 top / 1.893 m eski SIP0109260029'a yazıldı, asıl sipariş 0/850 açık).
// Sonda (✓B2, bu commit; ikisi de md5 ile geri alındı): ① öncelik turu (`doldur(st, line, true)`)
// devre dışı → 6 ❌ (§2a §2b §3a §3b §6 §8); ② öncelik turunda `specMatch` atlandı → 1 ❌ (§5).
// Kapalı yolun eski kodla birebirliği ayrıca 5000 rastgele girdiyle eski sürüme karşı ölçüldü (2026-12-03):
// 0 fark (aynı fuzz bayrak açıkken 1340 fark — duyarlı).
// =============================================================================
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import { distributeSacksToLines, type PoolSack, type SackAllocLine } from "../src/services/helpers/allocation.helper";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}`);
  } else {
    fail++;
    console.error(`❌ ${label}${extra ? ` — ${extra}` : ""}`);
  }
}

const D = (n: number) => new Prisma.Decimal(n);
const ITEM = "item-mitra";
const KREM = "renk-krem";
const BEJ = "renk-bej";

function roll(qty: number, opts: { color?: string; pref?: string[] } = {}) {
  return { itemId: ITEM, colorId: opts.color ?? KREM, width: D(150), currentQty: D(qty), ...(opts.pref ? { preferredOrderIds: opts.pref } : {}) };
}
function line(id: string, orderId: string, need: number, deadline: string, opts: { color?: string; branchId?: string | null } = {}): SackAllocLine {
  return {
    id, orderId, itemId: ITEM, colorId: opts.color ?? KREM, width: D(150), branchId: opts.branchId ?? null,
    need: D(need), deadline: new Date(deadline), orderDate: new Date(deadline), lineCreatedAt: new Date(deadline),
  };
}
/** Motor girdiyi mutasyona uğratır → her koşum taze kopya. */
function run(sacks: () => PoolSack[], lines: () => SackAllocLine[], fazla = false, oncelik = false) {
  return distributeSacksToLines(sacks(), lines(), 0, { fazlaSevk: fazla, isEmriOnceligi: oncelik }).map((r) => ({ sackId: r.sackId, lineId: r.orderLineId, qty: r.qty.toString() }));
}
const sum = (rows: { lineId: string; qty: string }[], lineId: string) =>
  rows.filter((r) => r.lineId === lineId).reduce((s, r) => s + Number(r.qty), 0);

// ── Canlı vakanın ikizi: ESKİ sipariş (L-OLD, termin erken) + iş emri siparişi (L-WO) ──
const vakaLines = () => [line("L-OLD", "O-OLD", 80, "2026-09-01"), line("L-WO", "O-WO", 50, "2026-10-26")];
const vakaSacks = (pref?: string[]): (() => PoolSack[]) => () => [
  { sackId: "S1", branchId: null, rolls: [roll(60, { pref }), roll(40, { pref })] },
];

// §1 — karakterizasyon (bayrak kapalı)
{
  const off = run(vakaSacks(), vakaLines);
  check("§1a kapalı: FIFO eski siparişi önce doldurur (L-OLD 80, L-WO 20) — bugünkü davranış",
    JSON.stringify(off) === JSON.stringify([{ sackId: "S1", lineId: "L-OLD", qty: "80" }, { sackId: "S1", lineId: "L-WO", qty: "20" }]),
    JSON.stringify(off));
  const offPref = run(vakaSacks(["O-WO"]), vakaLines);
  check("§1b kapalı: `preferredOrderIds` dolu olsa da çıktı BİREBİR aynı", JSON.stringify(offPref) === JSON.stringify(off), JSON.stringify(offPref));
  const offExplicit = distributeSacksToLines(vakaSacks(["O-WO"])(), vakaLines(), 0, false).map((r) => ({ sackId: r.sackId, lineId: r.orderLineId, qty: r.qty.toString() }));
  check("§1c eski boolean imza (fazla sevk=false) = öncelik kapalı", JSON.stringify(offExplicit) === JSON.stringify(off));

  // Çok çuval + şube + fazla sevk karakterizasyonu (sabit beklenen dizi).
  const multiSacks = (): PoolSack[] => [
    { sackId: "A", branchId: "B1", rolls: [roll(30), roll(30, { color: BEJ })] },
    { sackId: "B", branchId: "B1", rolls: [roll(70)] },
    { sackId: "C", branchId: null, rolls: [roll(25)] },
  ];
  const multiLines = () => [
    line("K1", "O1", 50, "2026-09-01", { branchId: "B1" }),
    line("K2", "O2", 40, "2026-09-05", { branchId: "B1" }),
    line("K3", "O3", 20, "2026-09-03", { branchId: "B1", color: BEJ }),
    line("K4", "O4", 10, "2026-09-02", { branchId: null }),
  ];
  const multiOff = run(multiSacks, multiLines);
  const beklenen = [
    { sackId: "A", lineId: "K1", qty: "30" }, { sackId: "A", lineId: "K3", qty: "20" },
    { sackId: "B", lineId: "K1", qty: "20" }, { sackId: "B", lineId: "K2", qty: "40" },
    { sackId: "C", lineId: "K4", qty: "10" },
  ];
  check("§1d kapalı: çok çuval/şube/renk karakterizasyonu sabit", JSON.stringify(multiOff) === JSON.stringify(beklenen), JSON.stringify(multiOff));
  const multiOffOver = run(multiSacks, multiLines, true);
  const beklenenOver = [
    { sackId: "A", lineId: "K1", qty: "30" }, { sackId: "A", lineId: "K3", qty: "30" },
    { sackId: "B", lineId: "K1", qty: "30" }, { sackId: "B", lineId: "K2", qty: "40" },
    { sackId: "C", lineId: "K4", qty: "25" },
  ];
  check("§1e kapalı + fazla sevk: artan mal FIFO'nun ilk uyan kalemine (sabit)", JSON.stringify(multiOffOver) === JSON.stringify(beklenenOver), JSON.stringify(multiOffOver));
}

// §2 — açık: iş emri siparişi önce
{
  const on = run(vakaSacks(["O-WO"]), vakaLines, false, true);
  check("§2a ⭐ açık: iş emri siparişi (L-WO) 50 m ile tam dolar", sum(on, "L-WO") === 50, JSON.stringify(on));
  check("§2b açık: kalan 50 m eski siparişe (L-OLD) FIFO ile", sum(on, "L-OLD") === 50, JSON.stringify(on));
  check("§2c açık: (çuval, kalem) çifti tek satır", on.length === 2 && new Set(on.map((r) => r.lineId)).size === 2);
}

// §3 — açık: iş emri kapasitesi dolunca kalan FIFO'ya; toplam değişmez
{
  const lines = () => [line("L-OLD", "O-OLD", 200, "2026-09-01"), line("L-WO", "O-WO", 30, "2026-10-26")];
  const on = run(vakaSacks(["O-WO"]), lines, false, true);
  const off = run(vakaSacks(["O-WO"]), lines);
  check("§3a açık: iş emri kalemi kapasitesi kadar (30)", sum(on, "L-WO") === 30, JSON.stringify(on));
  check("§3b açık: kalan 70 FIFO kalemine", sum(on, "L-OLD") === 70, JSON.stringify(on));
  check("§3c toplam tahsis bayraktan bağımsız (100)", sum(on, "L-OLD") + sum(on, "L-WO") === 100 && sum(off, "L-OLD") + sum(off, "L-WO") === 100);
}

// §4 — açık: seçili olmayan iş emri siparişine yazılmaz
{
  const lines = () => [line("L-OLD", "O-OLD", 80, "2026-09-01")];
  const on = run(vakaSacks(["O-WO"]), lines, false, true);
  check("§4 açık: iş emri siparişi seçili değilse metre yalnız seçili kaleme (80) — öncelik yazım yaratmaz",
    on.length === 1 && on[0].lineId === "L-OLD" && on[0].qty === "80", JSON.stringify(on));
}

// §5 — açık: renk farklıysa öncelik yok
{
  const lines = () => [line("L-OLD", "O-OLD", 80, "2026-09-01"), line("L-WO", "O-WO", 50, "2026-10-26", { color: BEJ })];
  const on = run(vakaSacks(["O-WO"]), lines, false, true);
  check("§5 açık: KREM top BEJ iş emri kalemine yazılmaz; FIFO kalemine gider", sum(on, "L-WO") === 0 && sum(on, "L-OLD") === 80, JSON.stringify(on));
}

// §6 — açık: çuvallar arası küresel öncelik
{
  const sacks = (): PoolSack[] => [
    { sackId: "S-DUZ", branchId: null, rolls: [roll(50)] },
    { sackId: "S-WO", branchId: null, rolls: [roll(50, { pref: ["O-WO"] })] },
  ];
  const lines = () => [line("L-OLD", "O-OLD", 50, "2026-09-01"), line("L-WO", "O-WO", 50, "2026-08-01")];
  const on = run(sacks, lines, false, true);
  const woRow = on.find((r) => r.lineId === "L-WO");
  check("§6 ⭐ açık: iş emri toplarının çuvalı (S-WO) iş emri kalemine yazılır, sıradan çuval eskiye",
    woRow?.sackId === "S-WO" && woRow.qty === "50" && on.find((r) => r.lineId === "L-OLD")?.sackId === "S-DUZ", JSON.stringify(on));
}

// §7 — açık + fazla sevk
{
  const lines = () => [line("L-OLD", "O-OLD", 10, "2026-09-01"), line("L-WO", "O-WO", 10, "2026-10-26")];
  const on = run(vakaSacks(["O-WO"]), lines, true, true);
  check("§7 açık + fazla sevk: artan 80 m iş emri kalemine yığılır (L-WO 90, L-OLD 10)",
    sum(on, "L-WO") === 90 && sum(on, "L-OLD") === 10, JSON.stringify(on));
}

// §8 — açık: farklı siparişler için üretilmiş toplar ayrı kova
{
  const sacks = (): PoolSack[] => [{ sackId: "S", branchId: null, rolls: [roll(40, { pref: ["O-A"] }), roll(60, { pref: ["O-B"] })] }];
  const lines = () => [line("L-A", "O-A", 100, "2026-09-01"), line("L-B", "O-B", 100, "2026-09-02")];
  const on = run(sacks, lines, false, true);
  check("§8 açık: O-A topu (40) O-A'ya, O-B topu (60) O-B'ye — FIFO karıştırmaz",
    sum(on, "L-A") === 40 && sum(on, "L-B") === 60, JSON.stringify(on));
}

// §9 — kaynak kapısı: tek bayrak, tek motor, iki çağıran
{
  const src = readFileSync(join(__dirname, "..", "src", "services", "shipping.service.ts"), "utf8");
  const compute = src.slice(src.indexOf("private async computeSackAllocations("), src.indexOf("private async writeShipmentAllocationsTx("));
  check("§9a computeSackAllocations bayrağı okur ve motora geçirir",
    /readShippingPreferWorkOrderOrder\(db\)/.test(compute) && /distributeSacksToLines\([^;]*isEmriOnceligi \}\)/.test(compute));
  const repair = src.slice(src.indexOf("async previewRepairAllocation("), src.indexOf("onarimKalemleriniKur(dagitim"));
  check("§9b onarım önizlemesi aynı bayrak + aynı kaynakla (`loadProducedForByRoll`) çağırır",
    /readShippingPreferWorkOrderOrder\(\)/.test(repair) && /loadProducedForByRoll\(/.test(repair) && /\{ fazlaSevk, isEmriOnceligi \},\s*\)/.test(repair));
  const preview = src.slice(src.indexOf("async previewCreateShipment("), src.indexOf("async previewCreateShipment(") + 6000);
  check("§9c önizleme gerçek yazımla aynı motoru çağırır (`computeSackAllocations`) ve `producedForOrders` döner",
    /this\.computeSackAllocations\(prisma/.test(preview) && /producedForOrders: data\.includeProducedFor === false \? \[\] : await this\.loadProducedForOrdersSummary\(sackIds\)/.test(preview));
}

console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
process.exit(fail > 0 ? 1 : 0);
