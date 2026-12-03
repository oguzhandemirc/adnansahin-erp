// =============================================================================
// TEST: KUMAŞ KARTI "MÜŞTERİ KUMAŞ ADLARI" — kumaşa göre liste ucu
// Çalıştır: npx tsx scripts/run-all-tests.ts test_customer_item_alias_by_item
// =============================================================================
// Uç: GET /api/items/:id/customer-aliases (yalnız okur; yazma müşteri ucundan,
// PUT/DELETE /api/customers/:customerId/item-aliases/:itemId). Controller +
// servis sunucusuz koşulur; hata `next(err)`e düşer.
//
// Ölçülen: UUID kapısı 400 · olmayan kumaş 404 · yalnız BU kumaşın satırları
// (başka kumaşınki gelmez) · bütün müşteriler, müşteri özeti (ad/kod/aktiflik) ·
// sıra createdAt desc · pasif ("Kullanımdan kalktı") kumaşın satırı da listelenir ·
// müşteri ucundan yazılan ad bu listede görünür (iki giriş aynı satır).
//
// NEGATİF SONDALAR (ölçüldü, geri alındı):
//   ① servisteki `where: { itemId }` kaldırılır → "başka kumaşın satırı gelmez" kırmızı
//   ② servisteki 404 kapısı kaldırılır          → "olmayan kumaş 404" kırmızı
// =============================================================================
import prisma, { pool } from "../src/lib/prisma";
import { ItemLifecycleStatus, ItemType } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { CustomerAliasController } from "../src/controllers/customer-alias.controller";
import { AppError } from "../src/utils/app-error";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? "✓" : "✗ FAIL:"} ${label}${extra ? ` — ${extra}` : ""}`);
}

const P = `TEST-CIAI-${Date.now().toString().slice(-7)}`;
const ctl = new CustomerAliasController();
const id: Record<string, string> = {};

type Sonuc = { status: number; body: unknown; err: unknown };

async function cagir(
  h: (req: Request, res: Response, next: NextFunction) => Promise<void>,
  params: Record<string, string>,
  body?: unknown,
): Promise<Sonuc> {
  const out: Sonuc = { status: 0, body: null, err: null };
  const res = {
    status: (s: number) => { out.status = s; return res; },
    json: (b: unknown) => { out.body = b; return res; },
  } as unknown as Response;
  const req = { params, body, user: { userId: undefined, permissions: ["*"] } } as unknown as Request;
  await h(req, res, (e?: unknown) => { out.err = e ?? null; });
  return out;
}

const durumu = (r: Sonuc): number => (r.err instanceof AppError ? r.err.statusCode : r.err ? -1 : r.status);

type Satir = { customerId: string; itemId: string; alias: string; customer: { id: string; code: string; name: string; isActive: boolean } };
const satirlar = (r: Sonuc): Satir[] => ((r.body as { data?: Satir[] } | null)?.data ?? []);

async function kur(): Promise<void> {
  for (const ad of ["A", "B"]) {
    id[ad] = (await prisma.customer.create({ data: { code: `${P}-${ad}`, name: `${P} ${ad}` }, select: { id: true } })).id;
  }
  const kumaslar: Array<[string, ItemLifecycleStatus]> = [
    ["I", ItemLifecycleStatus.ACTIVE],
    ["I_DIGER", ItemLifecycleStatus.ACTIVE],
  ];
  for (const [ad, lc] of kumaslar) {
    id[ad] = (await prisma.item.create({
      data: { code: `${P}-${ad}`, name: `${P} ${ad}`, itemType: ItemType.FABRIC, lifecycleStatus: lc },
      select: { id: true },
    })).id;
  }
}

async function kapilar(): Promise<void> {
  console.log("\n§1 — kapılar");
  const kotu = await cagir(ctl.listItemAliasesByItem, { id: "x" });
  check("UUID olmayan id → 400", durumu(kotu) === 400, (kotu.err as Error)?.message);
  const yok = await cagir(ctl.listItemAliasesByItem, { id: "00000000-0000-4000-8000-000000000000" });
  check("olmayan kumaş → 404", durumu(yok) === 404, `${durumu(yok)} ${(yok.err as Error)?.message ?? ""}`);
  const bos = await cagir(ctl.listItemAliasesByItem, { id: id.I });
  check("adı olmayan kumaş → 200 boş liste", bos.status === 200 && satirlar(bos).length === 0);
}

async function liste(): Promise<void> {
  console.log("\n§2 — müşteri ucundan yazılan ad kumaş listesinde");
  const yaz = async (c: string, i: string, alias: string) =>
    cagir(ctl.upsertItemAlias, { customerId: c, itemId: i }, { alias });
  check("A → I yazıldı", (await yaz(id.A, id.I, "aktos")).status === 200);
  check("B → I yazıldı", (await yaz(id.B, id.I, "kumaş b")).status === 200);
  check("A → I_DIGER yazıldı", (await yaz(id.A, id.I_DIGER, "başka")).status === 200);

  const r = await cagir(ctl.listItemAliasesByItem, { id: id.I });
  const s = satirlar(r);
  check("iki müşterinin satırı, sıra createdAt desc (B önce)", s.map((x) => x.customerId).join() === [id.B, id.A].join(),
    s.map((x) => x.customer?.name).join(" | "));
  check("başka kumaşın satırı gelmez", s.every((x) => x.itemId === id.I));
  check("ad BÜYÜK saklanmış (müşteri ucu normalize eder)", s.find((x) => x.customerId === id.A)?.alias === "AKTOS");
  const a = s.find((x) => x.customerId === id.A)?.customer;
  check("müşteri özeti: kod + ad + aktiflik", a?.code === `${P}-A` && a?.name === `${P} A` && a?.isActive === true);

  console.log("\n§3 — pasif kumaş da listelenir; silme listeden düşer");
  await prisma.item.update({ where: { id: id.I }, data: { lifecycleStatus: ItemLifecycleStatus.ARCHIVED, isActive: false } });
  const pasif = await cagir(ctl.listItemAliasesByItem, { id: id.I });
  check("pasif kumaşın satırları listelenir", satirlar(pasif).length === 2);
  const sil = await cagir(ctl.deleteItemAlias, { customerId: id.B, itemId: id.I });
  check("B silindi (müşteri ucu)", sil.status === 200, (sil.err as Error)?.message);
  const sonra = await cagir(ctl.listItemAliasesByItem, { id: id.I });
  check("silinen satır listeden düştü", satirlar(sonra).map((x) => x.customerId).join() === id.A);
}

async function temizle(): Promise<void> {
  const sus = <T>(p: Promise<T>) => p.catch(() => undefined);
  for (const k of ["A", "B"]) if (id[k]) await sus(prisma.customerItemAlias.deleteMany({ where: { customerId: id[k] } }));
  for (const k of ["I", "I_DIGER"]) if (id[k]) await sus(prisma.item.delete({ where: { id: id[k] } }));
  for (const k of ["A", "B"]) if (id[k]) await sus(prisma.customer.delete({ where: { id: id[k] } }));
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) {
    console.log(engel);
    fail++;
    return;
  }
  await kur();
  await kapilar();
  await liste();
}

main()
  .catch((e) => {
    console.error("HATA:", e);
    fail++;
  })
  .finally(async () => {
    await temizle().catch((e) => console.error("temizlik hatası:", e));
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    await prisma.$disconnect();
    await pool.end().catch(() => {});
    process.exit(fail > 0 ? 1 : 0);
  });
