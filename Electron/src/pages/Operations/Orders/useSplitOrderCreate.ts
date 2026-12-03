// "Her kalem ayrı sipariş" yaratma kancası (`order.oneLinePerOrder`) — saf mantık `order-split.ts`te.
// Bir kayıt basışı tek deneme; kalem token'ları denemenin alt anahtarı (`keyed`). Form create modunda her
// açılışta yeni deneme; belirsiz hatada kalem token'ları yapışır (yeniden dene → replay).
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAttemptToken } from "@/lib/attemptToken";
import { orderService } from "./service";
import type { Order } from "./types";
import { runSplitCreate, splitAttemptOutcome, type SplitResult, type SplittablePayload } from "./order-split";

const QUERY_KEY = "orders";

export function useSplitOrderCreate(createFormOpen: boolean) {
  const qc = useQueryClient();
  const splitAttempt = useAttemptToken();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (createFormOpen) splitAttempt.renew();
  }, [createFormOpen, splitAttempt]);

  const submit = async <L,>(payload: SplittablePayload<L>, keys: string[]): Promise<SplitResult[]> => {
    setPending(true);
    try {
      const results = await runSplitCreate({
        payload,
        keys,
        tokenFor: (key) => splitAttempt.keyed(key),
        create: (p) => orderService.createSplitPart(p as unknown as Partial<Order>),
      });
      const outcome = splitAttemptOutcome(results);
      if (outcome.ok) splitAttempt.onSuccess();
      else splitAttempt.onFailure(outcome.error);
      if (results.some((r) => r.ok)) void qc.invalidateQueries({ queryKey: [QUERY_KEY] });
      return results;
    } finally {
      setPending(false);
    }
  };

  return { submit, pending };
}
