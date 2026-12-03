// =============================================================================
// HER KALEM AYRI SİPARİŞ — tablet istemci bölmesi (`order.oneLinePerOrder`, fabrika kararı 2026-12-03)
// =============================================================================
// Panel `Electron/src/pages/Operations/Orders/order-split.ts` ile aynı kural (istemciler kod paylaşmaz):
// canlı sipariş YARATMA ucu değişmez; bayrak açıkken sihirbaz N kalem alır, kayıt `POST /orders`u N kez,
// SIRAYLA, her biri TEK kalemle çağırır; müşteri, şube ve termin her siparişe kopyalanır.
// İdempotency: kayıt basışı TEK deneme (`offline/attemptToken.useAttemptToken`), kalem token'ı denemenin alt
// anahtarı (`attempt.keyed(kalem.clientId)`); sonuç `splitAttemptOutcome`: hepsi kaydedildi → başarı; en az bir
// BELİRSİZ hata (ağ · zaman aşımı · 5xx) → token'lar yapışır (yeniden dene → replay, tek kayıt); yalnız kesin
// 4xx → yenilenir. Kaydedilen kalem taslaktan düşer, tekrar gitmez; bir kalemin hatası ötekileri durdurmaz.
// Bekçi: `orderSplit.test.ts`.
// =============================================================================
import { isAmbiguousFailure } from '../../../offline/entryAttempt';
import type { CreatedOrder, NewOrderLine, NewOrderPayload } from '../../../services/order.service';

export interface SplitOk {
  ok: true;
  key: string;
  order: CreatedOrder | null;
}
export interface SplitFail {
  ok: false;
  key: string;
  message: string;
  /** Sunucunun `details.code`u (varsa). */
  code: string | null;
  error: unknown;
}
export type SplitResult = SplitOk | SplitFail;

export function splitErrorOf(error: unknown): { message: string; code: string | null } {
  const e = error as { message?: string; details?: { code?: unknown } } | null | undefined;
  const code = e?.details?.code;
  return { message: e?.message || 'Sipariş açılamadı', code: typeof code === 'string' ? code : null };
}

/** Tek kalemli yük: başlık (müşteri · şube · termin) aynen, kalem tek, token kalemin. */
export function singleLinePayload(payload: Omit<NewOrderPayload, 'clientToken'>, line: NewOrderLine, clientToken: string): NewOrderPayload {
  return { ...payload, lines: [line], clientToken };
}

export interface RunSplitArgs {
  payload: Omit<NewOrderPayload, 'clientToken'>;
  /** Her kalemin token anahtarı — `payload.lines` ile aynı sırada. */
  keys: string[];
  tokenFor: (key: string) => string;
  create: (p: NewOrderPayload) => Promise<{ data?: CreatedOrder | null }>;
}

/** N kalem → N tek kalemli yaratma, SIRAYLA (paralel değil); biri düşerse ötekiler sürer. */
export async function runSplitCreate({ payload, keys, tokenFor, create }: RunSplitArgs): Promise<SplitResult[]> {
  if (keys.length !== payload.lines.length) throw new Error('Kalem anahtarı sayısı kalem sayısıyla eşleşmiyor');
  const results: SplitResult[] = [];
  for (const [i, line] of payload.lines.entries()) {
    const key = keys[i] as string;
    try {
      const res = await create(singleLinePayload(payload, line, tokenFor(key)));
      results.push({ ok: true, key, order: res?.data ?? null });
    } catch (error) {
      results.push({ ok: false, key, ...splitErrorOf(error), error });
    }
  }
  return results;
}

/** Deneme sonucu: belirsiz hata kesin 4xx'ten ÖNCE gelir (biri bile belirsizse kalem token'ları yapışmalı). */
export function splitAttemptOutcome(results: SplitResult[]): { ok: true } | { ok: false; error: unknown } {
  const failed = results.filter((r): r is SplitFail => !r.ok);
  if (failed.length === 0) return { ok: true };
  const ambiguous = failed.find((f) => isAmbiguousFailure(f.error));
  return { ok: false, error: (ambiguous ?? (failed[0] as SplitFail)).error };
}

/** Onay adımındaki kısa bilgi. */
export function splitNotice(lineCount: number): string {
  return `${lineCount} kalem → ${lineCount} ayrı sipariş oluşturulacak.`;
}
