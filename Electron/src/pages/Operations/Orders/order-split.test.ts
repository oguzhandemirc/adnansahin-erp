// =============================================================================
// BEKÇİ — "Her kalem ayrı sipariş" istemci bölmesi (`order-split.ts`, `order.oneLinePerOrder`)
// =============================================================================
// N kalem → N çağrı SIRAYLA, her biri tek kalem + kendi token'ı, başlık kopyalı; biri düşer ötekiler kalır;
// yeniden denemede belirsiz hatanın token'ı aynı, yalnız kesin 4xx'te yeni; elle numara yalnız tek kalemde gider.
// Deneme akışı kancayla (`useSplitOrderCreate`) aynıdır: `keyed` token + `splitAttemptOutcome` → onSuccess/onFailure.
// Negatif sonda (kırmızı görüldü): `splitAttemptOutcome`ta belirsiz öncelik (`ambiguous ??`) düşürülünce
// "belirsiz hata kesin 4xx'ten önce gelir" ❌; `singleLinePayload`ta `lines: [line]` yerine `lines` yazılınca "tek kalem" ❌.
// =============================================================================
import { describe, it, expect, vi } from "vitest";
import { createAttemptToken } from "@/lib/attemptToken";
import { runSplitCreate, singleLinePayload, splitAttemptOutcome, splitErrorOf, splitNotice, type SplitResult } from "./order-split";

type Line = { itemId: string; quantity: number };
type Payload = { orderNumber?: string; clientToken?: string; customerId: string; branchId: string | null; currency?: string; deadline: string | null; lines: Line[] };

const header = { customerId: "c1", branchId: "b1", currency: "USD", deadline: "2026-12-10T00:00:00.000Z" };
const L1: Line = { itemId: "i1", quantity: 10 };
const L2: Line = { itemId: "i2", quantity: 20 };
const L3: Line = { itemId: "i3", quantity: 30 };
const lines: Line[] = [L1, L2, L3];
const keys = ["k1", "k2", "k3"];
const itemOf = (p: Payload): string => p.lines[0]?.itemId ?? "";
const seqGen = () => {
  let n = 0;
  return () => `t${++n}`;
};
const http = (status: number, message = "hata", code?: string) =>
  Object.assign(new Error(message), { response: { status, data: { message, ...(code ? { details: { code } } : {}) } } });

/** Kancanın (`useSplitOrderCreate.submit`) deneme akışının React'siz ikizi. */
async function submitLike(attempt: ReturnType<typeof createAttemptToken>, payload: Payload, k: string[], create: (p: Payload) => Promise<{ data: { id: string; orderNumber: string } }>) {
  const results = await runSplitCreate<Payload, Line>({ payload, keys: k, tokenFor: (key) => attempt.keyed(key), create });
  const outcome = splitAttemptOutcome(results);
  if (outcome.ok) attempt.onSuccess();
  else attempt.onFailure(outcome.error);
  return results;
}

describe("runSplitCreate — N kalem → N ayrı sipariş", () => {
  it("⭐ 3 kalem → 3 çağrı, SIRAYLA, her biri tek kalem, farklı token, başlık alanları kopyalı", async () => {
    const order: string[] = [];
    let inFlight = 0;
    const create = vi.fn(async (p: Payload) => {
      inFlight++;
      expect(inFlight).toBe(1); // paralel değil
      await Promise.resolve();
      order.push(itemOf(p));
      inFlight--;
      return { data: { id: `o-${itemOf(p)}`, orderNumber: `SIP-${itemOf(p)}` } };
    });
    const res = await submitLike(createAttemptToken(seqGen()), { ...header, clientToken: "ana", lines }, keys, create);
    expect(create).toHaveBeenCalledTimes(3);
    expect(order).toEqual(["i1", "i2", "i3"]);
    const sent = create.mock.calls.map((c) => c[0]);
    for (const [i, p] of sent.entries()) {
      expect(p.lines).toEqual([lines[i]]);
      expect(p).toMatchObject(header);
      expect(p).not.toHaveProperty("orderNumber");
    }
    const tokens = sent.map((p) => p.clientToken);
    expect(new Set(tokens).size).toBe(3);
    expect(tokens).not.toContain("ana");
    expect(res.map((r) => (r.ok ? r.orderNumber : null))).toEqual(["SIP-i1", "SIP-i2", "SIP-i3"]);
  });

  it("⭐ biri düşer → ötekiler kayıtlı, özet doğru (mesaj + details.code)", async () => {
    const create = vi.fn(async (p: Payload) => {
      if (itemOf(p) === "i2") throw http(409, "Kalem kartı pasif", "ITEM_INACTIVE");
      return { data: { id: "x", orderNumber: `SIP-${itemOf(p)}` } };
    });
    const res = await submitLike(createAttemptToken(seqGen()), { ...header, lines }, keys, create);
    expect(create).toHaveBeenCalledTimes(3);
    expect(res.map((r) => (r.ok ? { ok: true, key: r.key, n: r.orderNumber } : { ok: false, key: r.key, m: r.message, c: r.code }))).toEqual([
      { ok: true, key: "k1", n: "SIP-i1" },
      { ok: false, key: "k2", m: "Kalem kartı pasif", c: "ITEM_INACTIVE" },
      { ok: true, key: "k3", n: "SIP-i3" },
    ]);
  });

  it("⭐ yeniden deneme yalnız düşenlerle: belirsiz hata (ağ) varken AYNI token'lar", async () => {
    const attempt = createAttemptToken(seqGen());
    const first = vi.fn(async (p: Payload) => {
      if (itemOf(p) === "i2") throw new Error("Network Error"); // belirsiz
      if (itemOf(p) === "i3") throw http(400, "Miktar geçersiz"); // kesin
      return { data: { id: "x", orderNumber: "SIP-1" } };
    });
    await submitLike(attempt, { ...header, lines }, keys, first);
    const firstTok = Object.fromEntries(first.mock.calls.map((c) => [itemOf(c[0]), c[0].clientToken]));

    const second = vi.fn(async (_p: Payload) => ({ data: { id: "y", orderNumber: "SIP-2" } }));
    const res = await submitLike(attempt, { ...header, lines: [L2, L3] }, ["k2", "k3"], second);
    const secondTok = Object.fromEntries(second.mock.calls.map((c) => [itemOf(c[0]), c[0].clientToken]));
    expect(second).toHaveBeenCalledTimes(2);
    expect(secondTok.i2).toBe(firstTok.i2);
    expect(secondTok.i3).toBe(firstTok.i3); // 4xx kalemin token'ı da korunur — zararsız, kayıt yazılmamıştır
    expect(res.every((r) => r.ok)).toBe(true);
  });

  it("yalnız kesin 4xx → yeni token; başarı sonrası (yeni deneme) yeni token", async () => {
    const attempt = createAttemptToken(seqGen());
    const fail = vi.fn(async (_p: Payload): Promise<{ data: { id: string; orderNumber: string } }> => {
      throw http(400, "Miktar geçersiz");
    });
    await submitLike(attempt, { ...header, lines: [L1, L2] }, ["k1", "k2"], fail);
    const t1 = fail.mock.calls.map((c) => c[0].clientToken);
    const ok = vi.fn(async (_p: Payload) => ({ data: { id: "y", orderNumber: "SIP" } }));
    await submitLike(attempt, { ...header, lines: [L1, L2] }, ["k1", "k2"], ok);
    const t2 = ok.mock.calls.map((c) => c[0].clientToken);
    expect(t2[0]).not.toBe(t1[0]);
    expect(t2[1]).not.toBe(t1[1]);
    await submitLike(attempt, { ...header, lines: [L1] }, ["k1"], ok);
    expect(ok.mock.calls[2]?.[0].clientToken).not.toBe(t2[0]);
  });
});

describe("splitAttemptOutcome / singleLinePayload / yardımcılar", () => {
  const fail = (error: unknown): SplitResult => ({ ok: false, key: "k", message: "m", code: null, error });
  it("⭐ belirsiz hata kesin 4xx'ten önce gelir; hepsi başarılı → ok", () => {
    const net = new Error("timeout");
    const bad = http(400);
    expect(splitAttemptOutcome([fail(bad), fail(net)])).toEqual({ ok: false, error: net });
    expect(splitAttemptOutcome([fail(bad)])).toEqual({ ok: false, error: bad });
    expect(splitAttemptOutcome([{ ok: true, key: "k", orderId: null, orderNumber: null }])).toEqual({ ok: true });
  });

  it("elle sipariş no yalnız yük zaten TEK kalemse korunur", () => {
    const one = singleLinePayload<Payload, Line>({ ...header, orderNumber: "SIP-EL", lines: [L1] }, L1, "t");
    expect(one.orderNumber).toBe("SIP-EL");
    const many = singleLinePayload<Payload, Line>({ ...header, orderNumber: "SIP-EL", lines }, L1, "t");
    expect(many).not.toHaveProperty("orderNumber");
  });

  it("hata kodu details.code'dan (body.code okunmaz); bilgi metni", () => {
    const e = Object.assign(new Error("x"), { response: { data: { message: "m", code: "BODY", details: { code: "DET" } } } });
    expect(splitErrorOf(e)).toEqual({ message: "m", code: "DET" });
    expect(splitErrorOf(Object.assign(new Error("x"), { response: { data: { message: "m", code: "BODY" } } })).code).toBeNull();
    expect(splitNotice(3)).toBe("3 kalem → 3 ayrı sipariş oluşturulacak.");
  });
});
