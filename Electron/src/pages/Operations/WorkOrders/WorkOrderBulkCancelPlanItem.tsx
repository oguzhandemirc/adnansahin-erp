import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { rollStatusLabels, type RollStatus } from "@/types/enums";
import { bulkRollDestination, type WoPlanned } from "./bulk-cancel";

const fmtM = (n: number) => `${formatNumber(Math.round(Number(n)))} m`;

/**
 * Toplu iptalde tek iş emri satırı — chevron ile açılır, etkilenen HER topu listeler
 * (kök kural: yıkıcı işlemde etkilenen her kayıt listelenir). Varsayılan kapalı.
 * Gideceği yer `bulkRollDestination`dan: toplu yol yalnız gerekçe gönderir.
 */
export function WorkOrderBulkCancelPlanItem({ item }: { item: WoPlanned }) {
  const [open, setOpen] = useState(false);
  const label = item.wo.workOrderNumber;
  const shownCount = item.rolls.length;
  return (
    <li className="rounded border" data-testid={`wo-bulk-cancel-item-${item.wo.id}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label} toplarını ${open ? "gizle" : "göster"}`}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-muted/40"
      >
        <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className="font-mono font-semibold">{label}</span>
        <span className="text-xs text-muted-foreground">
          {item.rollCount} top · {item.travelerCardCount} refakat kartı geçersiz olacak
        </span>
      </button>
      {open && (
        <div className="border-t px-2 py-1.5">
          {shownCount === 0 ? (
            <div className="text-xs text-muted-foreground">Etkilenen top yok.</div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[11px] text-muted-foreground">
                  <th scope="col" className="py-0.5 pr-2 font-medium">Barkod</th>
                  <th scope="col" className="py-0.5 pr-2 text-right font-medium">Metre</th>
                  <th scope="col" className="py-0.5 pr-2 font-medium">Şu an</th>
                  <th scope="col" className="py-0.5 font-medium">Gideceği yer</th>
                </tr>
              </thead>
              <tbody>
                {item.rolls.map((r) => {
                  const dest = bulkRollDestination(r);
                  return (
                    <tr key={r.id} data-testid={`wo-bulk-cancel-roll-${r.id}`} className="border-t border-border/50">
                      <td className="py-0.5 pr-2 font-mono">{r.barcode ?? "açık kumaş"}</td>
                      <td className="py-0.5 pr-2 text-right tabular-nums">{fmtM(r.currentQty)}</td>
                      <td className="py-0.5 pr-2 text-muted-foreground">
                        {r.stationName ?? rollStatusLabels[r.status as RollStatus] ?? r.status}
                      </td>
                      <td className={cn("py-0.5", dest === "STOCK" ? "font-medium" : "text-muted-foreground")}>
                        {dest === "STOCK" ? "Ham stok" : "Değişmez"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {item.rollsTruncated && (
            <div className="mt-1 text-[11px] text-muted-foreground">
              İlk {shownCount} / {item.rollCount} top gösteriliyor
            </div>
          )}
        </div>
      )}
    </li>
  );
}
