import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { safeFormat } from "@/lib/format";
import { lineLabel, metre, targetOf } from "./misallocated-utils";
import type { MisallocatedRow } from "./misallocatedService";

interface Props {
  rows: MisallocatedRow[];
  selected: ReadonlySet<string>;
  choices: Readonly<Record<string, string>>;
  onToggle: (allocationId: string, on: boolean) => void;
  onChoose: (row: MisallocatedRow) => void;
}

/**
 * Satır = bir tahsis: sevkiyat · çuval · metre · ŞU AN sayıldığı sipariş → ASIL sipariş.
 * ⚠️ Hedefi belirsiz ("Seçim gerekli") satır işaretlenemez — hedefsiz taşıma gönderilmez.
 */
export function MisallocatedTable({ rows, selected, choices, onToggle, onChoose }: Props) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-xs">
          <tr>
            <th className="w-8 px-2 py-2" />
            <th className="px-2 py-2 text-left font-medium">Sevkiyat</th>
            <th className="px-2 py-2 text-left font-medium">Çuval</th>
            <th className="px-2 py-2 text-right font-medium">Metre</th>
            <th className="px-2 py-2 text-left font-medium">Şu an sayıldığı sipariş</th>
            <th className="w-6 px-0 py-2" />
            <th className="px-2 py-2 text-left font-medium">Asıl sipariş</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Row
              key={r.allocationId}
              row={r}
              choice={choices[r.allocationId]}
              checked={selected.has(r.allocationId)}
              onToggle={onToggle}
              onChoose={onChoose}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({
  row,
  choice,
  checked,
  onToggle,
  onChoose,
}: {
  row: MisallocatedRow;
  choice: string | undefined;
  checked: boolean;
  onToggle: Props["onToggle"];
  onChoose: Props["onChoose"];
}) {
  const target = targetOf(row, choice);
  return (
    <tr className="border-t align-top" data-testid={`satir-${row.allocationId}`}>
      <td className="px-2 py-2">
        <Checkbox
          checked={checked && !!target}
          disabled={!target}
          aria-label={`${row.shipmentNo} çuval ${row.sackNo ?? "—"} seç`}
          title={target ? undefined : "Önce asıl siparişi seçin"}
          onCheckedChange={(v) => onToggle(row.allocationId, v === true)}
        />
      </td>
      <td className="px-2 py-2">
        <div className="font-mono text-sm">{row.shipmentNo}</div>
        <div className="text-xs text-muted-foreground">{safeFormat(row.dispatchedAt, "dd.MM.yyyy")}</div>
      </td>
      <td className="px-2 py-2 font-mono text-sm">{row.sackNo ?? "—"}</td>
      <td className="whitespace-nowrap px-2 py-2 text-right font-medium">{metre(row.qty)}</td>
      <td className="px-2 py-2">
        <div className="font-mono text-sm">{row.current.orderNumber}</div>
        <div className="text-xs text-muted-foreground">{lineLabel(row)}</div>
      </td>
      <td className="px-0 py-2 text-muted-foreground">
        <ArrowRight className="h-4 w-4" />
      </td>
      <td className="px-2 py-2">
        {row.needsChoice ? (
          <div className="flex items-center gap-2">
            {target ? (
              <span className="font-mono text-sm">{target.orderNumber}</span>
            ) : (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Seçim gerekli</span>
            )}
            <Button size="sm" variant="outline" className="h-7" onClick={() => onChoose(row)}>
              {target ? "Değiştir" : "Seç"}
            </Button>
            <span className="text-xs text-muted-foreground">{row.candidates.length} aday</span>
          </div>
        ) : (
          <span className="font-mono text-sm">{target?.orderNumber ?? "—"}</span>
        )}
      </td>
    </tr>
  );
}
