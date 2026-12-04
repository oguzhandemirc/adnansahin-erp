import type { ReactNode } from "react";
import { Filter, Sigma } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { SackTotals } from "./filteredTotals";

const int = (v: number) => formatNumber(v, 0);
const m1 = (v: number) => formatNumber(v, 1);

/**
 * Çuval listesinin ALT toplam şeridi (tablo altbilgisi). Filtre yokken bütün sevkiyatın
 * toplamını, filtre varken GÖRÜNEN kümenin toplamını "eşleşen / toplam" biçiminde söyler.
 * Kg çuval başına tek tartıdır: topların yalnız bir kısmı eşleşen çuvalın tam ağırlığı
 * girer ve bu durum yanında açıkça yazılır.
 */
export function ShipmentDetailTotalsBar({
  totals,
  all,
  isFiltering,
}: {
  totals: SackTotals;
  all: SackTotals;
  isFiltering: boolean;
}) {
  const of = (cur: string, whole: string) =>
    isFiltering ? (
      <>
        {cur}
        <span className="font-normal text-muted-foreground"> / {whole}</span>
      </>
    ) : (
      cur
    );

  return (
    <div
      role="status"
      aria-label={isFiltering ? "Filtrelenmiş toplam" : "Sevkiyat toplamı"}
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-t px-3 py-2 text-sm tabular-nums",
        isFiltering ? "bg-primary/5" : "bg-muted/30",
      )}
    >
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {isFiltering ? <Filter className="h-3.5 w-3.5 text-primary" /> : <Sigma className="h-3.5 w-3.5" />}
        {isFiltering ? "Filtre toplamı" : "Toplam"}
      </span>
      <Stat label="çuval" value={of(int(totals.sackCount), int(all.sackCount))} />
      <Stat label="top" value={of(int(totals.rollCount), int(all.rollCount))} />
      <Stat label="m" value={of(m1(totals.meters), m1(all.meters))} strong />
      <Stat
        label="kg"
        value={of(m1(totals.kg), m1(all.kg))}
        title="Çuvalların tartısı (kg çuval başına tek tartıdır, topa bölünmez)."
      />
      {(totals.partialSacks > 0 || totals.untaredSacks > 0) && (
        <span
          className="text-xs text-muted-foreground"
          title="Kg çuval başına tek tartıdır: topları kısmen eşleşen çuvalın tam ağırlığı kg toplamına girer; tartılmamış çuval girmez."
        >
          {[
            totals.partialSacks > 0 && `${int(totals.partialSacks)} çuval kısmi`,
            totals.untaredSacks > 0 && `${int(totals.untaredSacks)} çuval tartılmadı`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
      {totals.returnedCount > 0 && (
        <span className="ml-auto text-xs text-amber-700 dark:text-amber-400">
          İçinde iade: {int(totals.returnedCount)} top · {m1(totals.returnedMeters)} m
        </span>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  strong,
  title,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
  title?: string;
}) {
  return (
    <span className="flex items-baseline gap-1" title={title}>
      <span className={cn("font-semibold text-foreground", strong && "text-base font-bold")}>{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </span>
  );
}
