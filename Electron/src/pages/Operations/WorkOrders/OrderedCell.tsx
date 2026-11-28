import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { unmeasuredNote, woOrderedParts } from "./order-allocation";
import type { WorkOrder } from "./types";

const fmtM = (n: number) => n.toLocaleString("tr-TR", { useGrouping: false, maximumFractionDigits: 0 });

/** Liste "Sipariş" hücresinin dışa aktarım metni — ekrandakiyle aynı sayılar. */
export function orderedExportText(wo: WorkOrder): string {
  const p = woOrderedParts(wo);
  if (!p) return "—";
  const base = p.requested == null ? `${fmtM(p.open)} m` : `${fmtM(p.open)} / ${fmtM(p.requested)} m`;
  return p.unmeasured > 0 ? `${base} (+${p.unmeasured} metre dışı kalem)` : base;
}

/**
 * İş emri listesi "Sipariş" hücresi (2026-11-29): ana sayı BAKİYE (bağlı metre kalemlerinin
 * açığı), yanında sönük istenen toplam; metre dışı bağlı kalem varsa küçük işaret + baloncuk.
 * İki sayı da sunucudan (`orderedOpenMeters` / `orderedMeasuredMeters`), istemci toplamaz.
 */
export function OrderedCell({ wo }: { wo: WorkOrder }) {
  const p = woOrderedParts(wo);
  if (!p) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs tabular-nums">
      <span className="font-medium">{fmtM(p.open)}</span>
      {p.requested != null && <span className="text-muted-foreground">/ {fmtM(p.requested)}</span>}
      <span className="text-muted-foreground">m</span>
      {p.unmeasured > 0 && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                aria-label={unmeasuredNote(p.unmeasured)}
                className="rounded border border-amber-500/40 bg-amber-500/10 px-1 text-[10px] font-semibold text-amber-700 outline-none focus-visible:ring-1 focus-visible:ring-ring dark:text-amber-300"
              >
                +{p.unmeasured} kalem
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs whitespace-normal">{unmeasuredNote(p.unmeasured)}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  );
}
