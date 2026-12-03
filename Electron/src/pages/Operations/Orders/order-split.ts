// =============================================================================
// HER KALEM AYRI SİPARİŞ — istemcide bölme (`order.oneLinePerOrder`, fabrika kararı 2026-12-03)
// =============================================================================
// Kök kural: canlı sipariş YARATMA kodu değişmez. Bayrak açıkken form N kalem alır; kayıt mevcut
// `POST /api/orders` ucunu N kez, SIRAYLA, her biri TEK kalemle çağırır. Başlık alanları (müşteri, şube,
// para birimi, termin) her siparişe kopyalanır; elle sipariş no yalnız tek kalemde gider (N kayıt tek numarayı
// paylaşamaz — form bunu kayıttan önce reddeder).
//
// İdempotency: bir kayıt düğmesi basışı TEK mantıksal denemedir (`useAttemptToken`); her kalemin token'ı o
// denemenin alt anahtarıdır (`attempt.keyed(kalem.clientId)`). Deneme sonucu `splitAttemptOutcome`tan:
// hepsi kaydedildi → başarı (yeni deneme); en az bir BELİRSİZ hata (ağ · zaman aşımı · 5xx) → o hata ile düşer,
// bütün kalem token'ları yapışır → yeniden denemede sunucu replay'i tek kayıt verir; yalnız kesin 4xx → yenilenir
// (hiçbir şey yazılmamıştır). Kaydedilen kalem formdan düşer, tekrar gitmez. Bir kalemin hatası ötekileri durdurmaz.
// Bekçi: `order-split.test.ts`, `Teks-Erp/scripts/test_istemci_token_uretimi.ts` §7.
// =============================================================================
import { isAmbiguousFailure } from "@/lib/attemptToken";

/** Bölmenin dokunduğu en dar yük biçimi: başlık + kalem dizisi. */
export interface SplittablePayload<L> {
  orderNumber?: string;
  clientToken?: string;
  lines: L[];
}

/**
 * Tek kalemli yükü kurar: başlık aynen kopyalanır, token kalemin. Elle numara yalnız yük ZATEN tek kalemse
 * kalır (N > 1 kayıt tek numarayı paylaşamaz).
 */
export function singleLinePayload<P extends SplittablePayload<L>, L>(payload: P, line: L, clientToken: string): P {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { orderNumber, clientToken: _old, lines, ...header } = payload;
  const keepNumber = lines.length === 1 && orderNumber;
  return { ...(keepNumber ? { orderNumber } : {}), ...header, clientToken, lines: [line] } as P;
}

export interface SplitOk {
  ok: true;
  key: string;
  orderId: string | null;
  orderNumber: string | null;
}
export interface SplitFail {
  ok: false;
  key: string;
  message: string;
  /** Sunucunun `details.code`u (varsa). `body.code` okunmaz. */
  code: string | null;
  /** Ham hata — deneme sonucunun (belirsiz mi kesin mi) ölçüsü. */
  error: unknown;
}
export type SplitResult = SplitOk | SplitFail;

type ApiErr = {
  response?: { status?: number; data?: { message?: string; details?: { code?: string } } };
  message?: string;
} | null | undefined;

export function splitErrorOf(error: unknown): { message: string; code: string | null } {
  const e = error as ApiErr;
  return {
    message: e?.response?.data?.message ?? e?.message ?? "İşlem başarısız.",
    code: e?.response?.data?.details?.code ?? null,
  };
}

export interface RunSplitArgs<P extends SplittablePayload<L>, L> {
  /** Bütün kalemleri taşıyan (bugünkü) yük. */
  payload: P;
  /** Her kalemin token anahtarı — `payload.lines` ile aynı sırada. */
  keys: string[];
  /** Kalemin token'ı (denemenin alt anahtarı). */
  tokenFor: (key: string) => string;
  create: (p: P) => Promise<{ data?: { id?: string; orderNumber?: string | null } | null }>;
}

/** N kalem → N tek kalemli yaratma, SIRAYLA (paralel değil); biri düşerse ötekiler sürer. */
export async function runSplitCreate<P extends SplittablePayload<L>, L>({
  payload,
  keys,
  tokenFor,
  create,
}: RunSplitArgs<P, L>): Promise<SplitResult[]> {
  if (keys.length !== payload.lines.length) throw new Error("Kalem anahtarı sayısı kalem sayısıyla eşleşmiyor");
  const results: SplitResult[] = [];
  for (const [i, line] of payload.lines.entries()) {
    const key = keys[i] as string;
    try {
      const res = await create(singleLinePayload<P, L>(payload, line, tokenFor(key)));
      results.push({ ok: true, key, orderId: res?.data?.id ?? null, orderNumber: res?.data?.orderNumber ?? null });
    } catch (error) {
      results.push({ ok: false, key, ...splitErrorOf(error), error });
    }
  }
  return results;
}

/**
 * Denemenin sonucu: hepsi kaydedildiyse başarı; değilse denemeyi düşüren hata — belirsiz hata kesin 4xx'ten
 * ÖNCE gelir (biri bile belirsizse kalem token'ları yapışmalı; 4xx kalemin token'ını korumak zararsızdır,
 * o token'la hiçbir kayıt yazılmamıştır).
 */
export function splitAttemptOutcome(results: SplitResult[]): { ok: true } | { ok: false; error: unknown } {
  const failed = results.filter((r): r is SplitFail => !r.ok);
  if (failed.length === 0) return { ok: true };
  const ambiguous = failed.find((f) => isAmbiguousFailure(f.error));
  return { ok: false, error: (ambiguous ?? failed[0] as SplitFail).error };
}

/** Kayıttan önce gösterilen kısa bilgi. */
export function splitNotice(lineCount: number): string {
  return `${lineCount} kalem → ${lineCount} ayrı sipariş oluşturulacak.`;
}

/** Elle sipariş no bölmede kullanılamaz — form alan hatası. */
export const SPLIT_MANUAL_NUMBER_ERROR =
  "Her kalem ayrı sipariş olarak kaydedildiğinde sipariş numaraları otomatik atanır; alanı boş bırakın.";
