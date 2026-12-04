import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ALLOCATION_FILL_CLASS } from "@/lib/allocation-fill";
import { cn } from "@/lib/utils";
import { unmeasuredNote, woOrderedFill, woOrderedHint, woOrderedParts, type WoOrderedParts } from "./order-allocation";
import type { WorkOrder } from "./types";

const fmtM = (n: number) => n.toLocaleString("tr-TR", { useGrouping: false, maximumFractionDigits: 0 });

/** Hücrenin sayı metni: "2159 / 3000 m"; gönderilen bilinmiyorsa "3000 m"; metre kalemi yoksa null. */
function orderedNumbersText(p: WoOrderedParts): string | null {
  if (!(p.requested > 0)) return null;
  return p.shipped == null ? `${fmtM(p.requested)} m` : `${fmtM(p.shipped)} / ${fmtM(p.requested)} m`;
}

/** Liste "Sipariş" hücresinin dışa aktarım metni — ekrandakiyle aynı sayılar ("gönderilen / istenen m"). */
export function orderedExportText(wo: WorkOrder): string {
  const p = woOrderedParts(wo);
  if (!p) return "—";
  const base = orderedNumbersText(p) ?? "—";
  return p.unmeasured > 0 ? `${base} (+${p.unmeasured} metre dışı kalem)` : base;
}

/**
 * İş emri listesi "Sipariş" hücresi (2026-12-04 kullanıcı kararı): tek satır "gönderilen / istenen m";
 * soldaki gönderilen BRÜT sevk, sağdaki istenen. Kalan yalnız üstüne gelince (baloncuk).
 * Tam gönderimde gönderilen yeşil, fazlasında amber. Metre dışı bağlı kalem varsa küçük işaret + baloncuk.
 * Sayılar sunucudan (`orderedShippedMeters` / `orderedMeasuredMeters` / `orderedOpenMeters`), istemci toplamaz.
 */
export function OrderedCell({ wo }: { wo: WorkOrder }) {
  const p = woOrderedParts(wo);
  if (!p) return <span className="text-muted-foreground">—</span>;
  const hint = woOrderedHint(p);
  const hasNumbers = p.requested > 0;
  const numbers = !hasNumbers ? (
    <span className="text-muted-foreground">—</span>
  ) : (
    <span
      data-testid="wo-ordered-numbers"
      tabIndex={hint ? 0 : undefined}
      aria-label={hint ? `${orderedNumbersText(p)} · ${hint}` : undefined}
      className="inline-flex items-center gap-1 rounded outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      {p.shipped != null && (
        <>
          <span className={cn("font-medium", ALLOCATION_FILL_CLASS[woOrderedFill(p)])}>{fmtM(p.shipped)}</span>
          <span className="text-muted-foreground">/</span>
        </>
      )}
      <span>{fmtM(p.requested)}</span>
      <span className="text-muted-foreground">m</span>
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs tabular-nums">
      {hint ? (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>{numbers}</TooltipTrigger>
            <TooltipContent>{hint}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : (
        numbers
      )}
      {p.unmeasured > 0 && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                aria-label={unmeasuredNote(p.unmeasured)}
                className="rounded border border-amber-500/40 bg-amber-500/10 px-1 text-xs font-semibold text-amber-700 outline-none focus-visible:ring-1 focus-visible:ring-ring dark:text-amber-300"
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
