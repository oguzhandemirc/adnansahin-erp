// =============================================================================
// Karşılanma primitifleri — spec eşleştirme + FIFO tahsis (SAF, DB-bağımsız)
// =============================================================================
// GEVŞEK MODEL: top→sipariş bağı YOK. Karşılanma birimi = spec (kalem+renk+en);
// aynı spec'in topları fungible. Bu modül üç yerde paylaşılır:
//   • shipping.service (getShipmentById projeksiyonu, listOpenOrders spec eşleşmesi)
//   • shipping.service (writeShipmentAllocationsTx — sevk-anı çuval-farkındalı FIFO)
//   • subcontractor.service (fason doğrudan sevk önizlemesi — aynı FIFO/spec mantığı)
// Tek karşılanma kaynağı; kopya algoritma yok.
// =============================================================================

import { Prisma } from "@prisma/client";

export const D0 = (): Prisma.Decimal => new Prisma.Decimal(0);

export interface RollSpec {
  itemId: string;
  colorId: string | null;
  width: Prisma.Decimal | null;
  currentQty: Prisma.Decimal;
  /**
   * Topun ÜRETİLDİĞİ siparişler (iş emri bağından sevk anında türetilir —
   * `roll-produced-for.helper`; top↔sipariş bağı DEĞİL). Yalnız
   * `distributeSacksToLines`in iş emri önceliği açıkken okunur; diğer
   * fonksiyonlar (`allocate`, `computeLoadedByLine`, `buildPool`) yok sayar.
   */
  preferredOrderIds?: readonly string[];
}

export interface LineForAlloc {
  id: string;
  itemId: string;
  colorId: string | null;
  width: Prisma.Decimal | null;
  quantity: Prisma.Decimal;
  shippedQty: Prisma.Decimal;
  deadline: Date | null;
  orderDate: Date;
  lineCreatedAt: Date;
}

// item kesin; renk/en ikisi de doluysa eşit olmalı, biri null ise gevşek eşleşir.
export function specMatch(
  a: { itemId: string; colorId: string | null; width: Prisma.Decimal | null },
  b: { itemId: string; colorId: string | null; width: Prisma.Decimal | null },
  /**
   * EN TOLERANSI (cm) — `shipping.allocationWidthToleranceCm`. Varsayılan 0 =
   * TAM EŞİTLİK, yani bugünkü davranış bayt-bayt korunur.
   *
   * ⚠️ TOLERANS YALNIZ ENE UYGULANIR. Kumaş ve renk KESİN eşleşmek zorundadır ve
   * bu pazarlık dışıdır: yanlış rengi bir siparişe yazmak defteri sessizce
   * bozar, yanlış eni yazmak ise sahada zaten kabul edilen bir sapmadır
   * (kullanıcı beyanı 2026-09-06: "desen-renk kesin eşleşmeli, en değeri bazen
   * değişiklik gösterebilir").
   *
   * ÖLÇÜM (fabrika yedeği 2026-09-05): en yüzünden yazılamayan 950 m / 25 top ve
   * gözlenen iki fark 0,1 cm ile 5 cm. Yani küçük bir tolerans o kümenin
   * tamamını kurtarır; büyük bir tolerans ise farklı ürünleri birbirine yazar.
   */
  enToleransCm: number = 0
): boolean {
  if (a.itemId !== b.itemId) return false;
  if (a.colorId != null && b.colorId != null && a.colorId !== b.colorId) return false;
  if (a.width != null && b.width != null) {
    const fark = new Prisma.Decimal(a.width).minus(new Prisma.Decimal(b.width)).abs();
    // `enToleransCm <= 0` dalında `greaterThan(0)` tam eşitlik demektir — eski
    // `!equals(...)` ile birebir aynı hüküm, kayan nokta payı EKLENMEZ.
    if (fark.greaterThan(enToleransCm > 0 ? enToleransCm : 0)) return false;
  }
  return true;
}

// Spec havuzu (exact key itemId|colorId|width) — toplam metrajı gruplar.
export function buildPool(rolls: RollSpec[]) {
  const pool: {
    itemId: string;
    colorId: string | null;
    width: Prisma.Decimal | null;
    remaining: Prisma.Decimal;
  }[] = [];
  const poolByKey = new Map<string, (typeof pool)[number]>();
  for (const r of rolls) {
    const key = `${r.itemId}|${r.colorId ?? ""}|${r.width == null ? "" : new Prisma.Decimal(r.width).toString()}`;
    let e = poolByKey.get(key);
    if (!e) {
      e = { itemId: r.itemId, colorId: r.colorId, width: r.width, remaining: D0() };
      poolByKey.set(key, e);
      pool.push(e);
    }
    e.remaining = e.remaining.plus(r.currentQty);
  }
  return pool;
}

// Satır FIFO: termin → sipariş tarihi → satır oluşturma.
export function lineFifoCmp(
  a: { deadline: Date | null; orderDate: Date; lineCreatedAt: Date },
  b: { deadline: Date | null; orderDate: Date; lineCreatedAt: Date }
): number {
  const ad = a.deadline ? a.deadline.getTime() : Infinity;
  const bd = b.deadline ? b.deadline.getTime() : Infinity;
  if (ad !== bd) return ad - bd;
  const ao = a.orderDate.getTime();
  const bo = b.orderDate.getTime();
  if (ao !== bo) return ao - bo;
  return a.lineCreatedAt.getTime() - b.lineCreatedAt.getTime();
}

/**
 * Spec-toplam → seçilen sipariş satırlarına termin→tarih FIFO dağıt. Her satır
 * (quantity − shippedQty) kadar doldurulur; havuz biterse eksik, artarsa fazla
 * (tahsis edilmez). Saf — canlı önizleme ve fason doğrudan sevk aynı sonucu üretir.
 */
export function allocate(
  rolls: RollSpec[],
  lines: LineForAlloc[]
): Map<string, Prisma.Decimal> {
  const pool = buildPool(rolls);
  const sorted = [...lines].sort(lineFifoCmp);

  const result = new Map<string, Prisma.Decimal>();
  for (const line of sorted) {
    let need = Prisma.Decimal.max(0, line.quantity.minus(line.shippedQty));
    if (need.lessThanOrEqualTo(0)) continue;
    let alloc = D0();
    for (const e of pool) {
      if (need.lessThanOrEqualTo(0)) break;
      if (e.remaining.lessThanOrEqualTo(0)) continue;
      if (!specMatch(e, line)) continue;
      const take = Prisma.Decimal.min(need, e.remaining);
      e.remaining = e.remaining.minus(take);
      need = need.minus(take);
      alloc = alloc.plus(take);
    }
    if (alloc.greaterThan(0)) result.set(line.id, alloc);
  }
  return result;
}

/**
 * GÖSTERİM için GERÇEK okutulan metraj — satır başına KAPSIZ (uncapped). allocate
 * satırı `need`'de kapatıp fazlalığı düşürür (karşılanma için doğru); bu ise operatörün
 * gördüğü GERÇEK rakamı üretir ("okutulan 100 / istenen 50"). Hiçbir satıra uymayan
 * top (yabancı) satır görünümünde yer almaz (çuval içeriğinde görünür).
 */
export function computeLoadedByLine(
  rolls: RollSpec[],
  lines: LineForAlloc[]
): Map<string, Prisma.Decimal> {
  const pool = buildPool(rolls);
  const sorted = [...lines].sort(lineFifoCmp);
  const need = new Map<string, Prisma.Decimal>();
  for (const l of sorted) need.set(l.id, Prisma.Decimal.max(0, l.quantity.minus(l.shippedQty)));

  const loaded = new Map<string, Prisma.Decimal>();
  const add = (id: string, q: Prisma.Decimal) => loaded.set(id, (loaded.get(id) ?? D0()).plus(q));

  // 1) Capped kısım — allocate ile birebir.
  for (const line of sorted) {
    let rem = need.get(line.id)!;
    if (rem.lessThanOrEqualTo(0)) continue;
    for (const e of pool) {
      if (rem.lessThanOrEqualTo(0)) break;
      if (e.remaining.lessThanOrEqualTo(0)) continue;
      if (!specMatch(e, line)) continue;
      const take = Prisma.Decimal.min(rem, e.remaining);
      e.remaining = e.remaining.minus(take);
      rem = rem.minus(take);
      add(line.id, take);
    }
  }

  // 2) Overflow — kalan pool'u eşleşen satırlara dağıt (son satıra kalanı vererek drift'i önle).
  for (const e of pool) {
    if (e.remaining.lessThanOrEqualTo(0)) continue;
    const matching = sorted.filter((l) => specMatch(e, l));
    if (matching.length === 0) continue;
    const totalNeed = matching.reduce((s, l) => s.plus(need.get(l.id) ?? D0()), D0());
    let dist = D0();
    matching.forEach((l, i) => {
      const last = i === matching.length - 1;
      const share = last
        ? e.remaining.minus(dist)
        : totalNeed.greaterThan(0)
          ? e.remaining.times(need.get(l.id)!).dividedBy(totalNeed)
          : e.remaining.dividedBy(matching.length);
      dist = dist.plus(share);
      add(l.id, share);
    });
  }
  return loaded;
}

// =============================================================================
// ÇUVAL-FARKINDALI FIFO — sevk-anı tahsis çekirdeği (writeShipmentAllocationsTx)
// =============================================================================

/** Havuz çuvalı — createdAt sırasına göre FIFO; içeriği (rolls) spec-toplam taşır. */
export interface PoolSack {
  sackId: string;
  branchId: string | null;
  rolls: RollSpec[];
}

/** Rebalance satırı — need = quantity − shippedQty − frozenPacked (çağıran hesaplar). */
export interface SackAllocLine {
  id: string;
  itemId: string;
  colorId: string | null;
  width: Prisma.Decimal | null;
  branchId: string | null; // siparişin şubesi — çuval şubesiyle eşleşmeli
  /** Kalemin siparişi — yalnız iş emri önceliği okur (`RollSpec.preferredOrderIds` ile eşleşme). */
  orderId?: string;
  need: Prisma.Decimal;
  deadline: Date | null;
  orderDate: Date;
  lineCreatedAt: Date;
}

/** Havuz kalemi + topların üretildiği siparişler (iş emri önceliği için). */
type PreferredPoolEntry = ReturnType<typeof buildPool>[number] & { preferred: ReadonlySet<string> };
const NO_PREFERRED: ReadonlySet<string> = new Set();

/**
 * `buildPool`un öncelikli ikizi: anahtar = spec + üretildiği sipariş kümesi.
 * Aynı spec'te farklı siparişler için üretilmiş toplar AYRI kovadadır, yoksa
 * A siparişinin topu B'nin önceliğiyle yazılırdı. Öncelikli kimliği olmayan
 * toplar için anahtar `buildPool`unkiyle aynı kovaya düşer.
 */
function buildPreferredPool(rolls: RollSpec[]): PreferredPoolEntry[] {
  const pool: PreferredPoolEntry[] = [];
  const byKey = new Map<string, PreferredPoolEntry>();
  for (const r of rolls) {
    const pref = [...new Set(r.preferredOrderIds ?? [])].sort();
    const key = `${r.itemId}|${r.colorId ?? ""}|${r.width == null ? "" : new Prisma.Decimal(r.width).toString()}|${pref.join(",")}`;
    let e = byKey.get(key);
    if (!e) {
      e = { itemId: r.itemId, colorId: r.colorId, width: r.width, remaining: D0(), preferred: pref.length ? new Set(pref) : NO_PREFERRED };
      byKey.set(key, e);
      pool.push(e);
    }
    e.remaining = e.remaining.plus(r.currentQty);
  }
  return pool;
}

/** `distributeSacksToLines` seçenekleri (dördüncü parametrenin nesne biçimi). */
export interface DistributeOptions {
  fazlaSevk?: boolean;
  isEmriOnceligi?: boolean;
}

/** Çuval şube-eşleşmesi: ikisi de null veya eşit (sevkiyatın tek-şube invariant'ıyla tutarlı). */
function branchMatch(sackBranchId: string | null, lineBranchId: string | null): boolean {
  return (sackBranchId ?? null) === (lineBranchId ?? null);
}

/**
 * Depodaki çuvalları açık sipariş satırlarına ÇUVAL-FARKINDALI FIFO ile dağıt.
 * İki boyutta FIFO: çuvallar FIFO sırasında (createdAt asc — çağıran sıralar), satırlar
 * termin→tarih sırasında. Her (çuval, satır) çifti için tahsis metrajı üretir → SackAllocation
 * defteri. Bir çuvalın bir satıra hiç uymayan içeriği (spec/şube) tahsis edilmez (fazla mal).
 *
 * SAF: DB'ye dokunmaz. Girdideki `need` ve `remaining` değerleri MUTASYONA uğrar (kopya
 * verilmeli değil — çağıran taze diziler kurar).
 */
export function distributeSacksToLines(
  sacks: PoolSack[], // FIFO sırasında (createdAt asc, id)
  lines: SackAllocLine[],
  /** EN toleransı (cm) — `shipping.allocWidthToleranceCm`. 0 = tam eşitlik (varsayılan). */
  enToleransCm: number = 0,
  /**
   * `boolean` = yalnız FAZLA SEVK (eski imza, çağıranlar bozulmaz); nesne = iki seçenek.
   * • `fazlaSevk` — FAZLA SEVK deftere yazılsın mı (`shipping.allowOverAllocation`).
   *   false = bugünkü davranış: tahsis kalemin kalan ihtiyacını AŞAMAZ ve aşan mal
   *   hiçbir satıra yazılmaz. true = normal tur bittikten sonra ARTAN mal, spec'i
   *   tutan satırlara dağıtılır; `shippedQty` ısmarlananı geçebilir.
   * • `isEmriOnceligi` — İŞ EMRİ SİPARİŞİ ÖNCELİĞİ (`shipping.preferWorkOrderOrder`).
   *   false = bugünkü davranış, çıktı bayt-bayt aynı (havuz `buildPool`, öncelik
   *   turu koşmaz). true = BÜTÜN çuvallarda ÖNCE topun `preferredOrderIds`ine giren
   *   (ve spec/şubesi tutan) kalemler FIFO sırasıyla doldurulur; sonra normal FIFO
   *   turu kalan metreyi bütün kalemlere dağıtır. Kapasite (`need`) iki turda
   *   ortaktır — öncelik tahsisi büyütmez, yalnız SIRAYI değiştirir. Yalnız VERİLEN
   *   (seçili sipariş) kalemlerine yazılır: seçili olmayan iş emri siparişi bu
   *   fonksiyona hiç gelmez. Fazla sevk turunda da hedef önce iş emri kalemidir.
   */
  secenek: boolean | DistributeOptions = false
): { sackId: string; orderLineId: string; qty: Prisma.Decimal }[] {
  const fazlaSevkYazilsin = typeof secenek === "boolean" ? secenek : (secenek.fazlaSevk ?? false);
  const isEmriOnceligi = typeof secenek === "boolean" ? false : (secenek.isEmriOnceligi ?? false);
  const sortedLines = [...lines].sort(lineFifoCmp);
  const result: { sackId: string; orderLineId: string; qty: Prisma.Decimal }[] = [];

  // Çuval başına çalışma durumu. Aynı (çuval, kalem) çifti TEK satırdır: öncelik
  // turu ile FIFO turu aynı kaleme yazarsa toplanır. Öncelik kapalıyken her çift
  // FIFO turunda bir kez görülür, yani bu birleştirme bugünkü çıktıyı değiştirmez.
  const states = sacks.map((sack) => {
    const pool: PreferredPoolEntry[] = isEmriOnceligi
      ? buildPreferredPool(sack.rolls)
      : buildPool(sack.rolls).map((e) => ({ ...e, preferred: NO_PREFERRED }));
    return { sack, pool, rows: new Map<string, { sackId: string; orderLineId: string; qty: Prisma.Decimal }>() };
  });
  type SackState = (typeof states)[number];

  const yaz = (st: SackState, lineId: string, qty: Prisma.Decimal) => {
    const mevcut = st.rows.get(lineId);
    if (mevcut) mevcut.qty = mevcut.qty.plus(qty);
    else {
      const row = { sackId: st.sack.sackId, orderLineId: lineId, qty };
      st.rows.set(lineId, row);
      result.push(row);
    }
  };
  const oncelikli = (e: PreferredPoolEntry, line: SackAllocLine) => line.orderId != null && e.preferred.has(line.orderId);
  const doldur = (st: SackState, line: SackAllocLine, yalnizOncelikli: boolean) => {
    let allocForLine = D0();
    for (const e of st.pool) {
      if (line.need.lessThanOrEqualTo(0)) break;
      if (e.remaining.lessThanOrEqualTo(0)) continue;
      if (yalnizOncelikli && !oncelikli(e, line)) continue;
      if (!specMatch(e, line, enToleransCm)) continue;
      const take = Prisma.Decimal.min(line.need, e.remaining);
      e.remaining = e.remaining.minus(take);
      line.need = line.need.minus(take);
      allocForLine = allocForLine.plus(take);
    }
    if (allocForLine.greaterThan(0)) yaz(st, line.id, allocForLine);
  };

  // ÖNCELİK TURU — yalnız bayrak açıkken, BÜTÜN çuvallarda FIFO turundan ÖNCE:
  // top önce ÜRETİLDİĞİ siparişin kalemine. Küresel (çuval çuval değil), yoksa
  // ilk çuvalın sıradan topları iş emri kalemini doldurur ve sonraki çuvaldaki
  // asıl toplar eski siparişe giderdi — metre aynı, çuval atfı yanlış olurdu.
  if (isEmriOnceligi) {
    for (const st of states) {
      for (const line of sortedLines) {
        if (line.need.lessThanOrEqualTo(0)) continue;
        if (!branchMatch(st.sack.branchId, line.branchId)) continue;
        doldur(st, line, true);
      }
    }
  }

  for (const st of states) {
    for (const line of sortedLines) {
      if (line.need.lessThanOrEqualTo(0)) continue;
      if (!branchMatch(st.sack.branchId, line.branchId)) continue;
      doldur(st, line, false);
    }

    // FAZLA SEVK TURU — yalnız bayrak açıkken. Normal turdan ARTAN mal (kalemler
    // dolduğu için yazılamayan), spec'i ve şubesi tutan satırlara dağıtılır.
    // ⚠️ TEK SATIRA yığılır (spec'i tutan İLK uygun satır): fazlalığı satırlara
    // oranlamak, hangi kaleme ne kadar fazla gittiğini UYDURMAK olurdu. FIFO
    // sırası zaten termin önceliğini taşıyor. İş emri önceliği açıkken hedef
    // önce topun üretildiği siparişin kalemidir.
    if (fazlaSevkYazilsin) {
      for (const e of st.pool) {
        if (e.remaining.lessThanOrEqualTo(0)) continue;
        const uyan = (l: SackAllocLine) => branchMatch(st.sack.branchId, l.branchId) && specMatch(e, l, enToleransCm);
        const hedef =
          (isEmriOnceligi ? sortedLines.find((l) => uyan(l) && oncelikli(e, l)) : undefined) ?? sortedLines.find(uyan);
        if (!hedef) continue; // spec'i tutan satır yoksa mal gerçekten sipariş dışı
        yaz(st, hedef.id, e.remaining);
        e.remaining = D0();
      }
    }
  }
  return result;
}
