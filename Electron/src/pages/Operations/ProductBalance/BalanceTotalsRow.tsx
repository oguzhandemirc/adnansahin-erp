import { formatNumber } from "@/lib/format";
import type { BalanceTotals } from "./balanceTotals";

const m0 = (n: number) => formatNumber(n, 0);

/** Kumaş Dengesi tablosunun yapışkan alt satırı: görünen grupların toplamı; Ham hücresi bilerek boş. */
export function BalanceTotalsRow({ t }: { t: BalanceTotals }) {
  return (
    <tfoot className="sticky bottom-0 z-10 bg-muted">
      <tr data-testid="balance-totals" className="border-t-2 font-semibold [&>td]:px-3 [&>td]:py-2">
        <td className="text-left">Toplam · {t.groupCount} kumaş</td>
        <td />
        <td className="text-right">{m0(t.talep)}</td>
        <td className="text-right">{m0(t.depo)}</td>
        <td className="text-right">{m0(t.uretimde)}</td>
        <td
          className="text-right font-normal text-muted-foreground"
          title="Ham toplanmaz: renksiz ham aynı kumaşın her rengine sayılır, toplamak aynı topu birkaç kez sayardı."
        >
          —
        </td>
        <td className="text-right text-amber-600 dark:text-amber-400">{m0(t.uretilecek)} m</td>
        <td />
      </tr>
    </tfoot>
  );
}
