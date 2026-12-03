import { useQuery } from "@tanstack/react-query";
import { List } from "lucide-react";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import { formatNumber } from "@/lib/format";
import { workOrderService } from "../service";
import { OUTPUT_ROLLS_ANCHOR, QUALITY_LABEL, isMissingEndpoint } from "./output-rolls";

/**
 * Yan panelde Çıkan Toplar — yer dar: yalnız sunucu özeti + "Listeyi aç" (detay
 * sayfasındaki tam listeye götürür, bölüme kaydırır). Eski sunucuda uç yoksa hiç çizilmez.
 */
export function OutputRollsTeaser({ workOrderId, onBeforeOpen }: { workOrderId: string; onBeforeOpen?: () => void }) {
  const openTarget = useOpenTarget();
  const q = useQuery({
    queryKey: ["work-order-output-rolls", workOrderId, "teaser"],
    queryFn: () => workOrderService.getOutputRolls(workOrderId, { pageSize: 1 }),
    staleTime: 30_000,
    retry: (n, err) => !isMissingEndpoint(err) && n < 2,
  });
  const d = q.data?.data;
  if (!d) return null;
  return (
    <div className="card" data-testid="output-rolls-teaser">
      <div className="wc-sum">
        <span className="comp">Çıkan:</span>
        <span className="big num">
          {d.summary.count} top · {formatNumber(d.summary.exitMeters, 0)} m
        </span>
        <span className="comp">{d.applied.quality.map((k) => QUALITY_LABEL[k]).join(" + ")}</span>
        <button
          type="button"
          className="chip dim"
          title="Sol tık: bu sekmede · Shift/Ctrl+tık: yeni sekmede"
          onClick={(e) => {
            onBeforeOpen?.();
            openTarget(`/operations/work-orders/${workOrderId}`, e, { focusSection: OUTPUT_ROLLS_ANCHOR });
          }}
        >
          <List className="mr-1 inline h-3 w-3" />
          Listeyi aç
        </button>
      </div>
    </div>
  );
}
