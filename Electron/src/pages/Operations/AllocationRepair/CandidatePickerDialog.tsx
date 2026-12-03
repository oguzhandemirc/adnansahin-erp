import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { orderStatusLabels } from "@/types/enums";
import { lineLabel, metre } from "./misallocated-utils";
import type { MisallocatedRow } from "./misallocatedService";

/**
 * ASIL SİPARİŞİ SEÇ — çok adaylı satır. Seçici doğrudan modal açar (combobox yok);
 * her aday kendi satırında: sipariş no · miktar · gönderilen · durum · "Bunu seç".
 */
export function CandidatePickerDialog({
  row,
  value,
  onOpenChange,
  onPick,
}: {
  row: MisallocatedRow | null;
  value: string | undefined;
  onOpenChange: (open: boolean) => void;
  onPick: (allocationId: string, orderLineId: string) => void;
}) {
  return (
    <Dialog open={!!row} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Asıl siparişi seçin</DialogTitle>
          <DialogDescription>
            {row
              ? `${row.shipmentNo} · çuval ${row.sackNo ?? "—"} · ${metre(row.qty)} · ${lineLabel(row)}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {row && (
          <div className="max-h-80 overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/60 text-xs">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Sipariş</th>
                  <th className="px-2 py-1.5 text-right font-medium">Miktar</th>
                  <th className="px-2 py-1.5 text-right font-medium">Gönderilen</th>
                  <th className="px-2 py-1.5 text-left font-medium">Durum</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {row.candidates.map((c) => (
                  <tr key={c.orderLineId} className="border-t" data-testid={`aday-${c.orderNumber}`}>
                    <td className="px-2 py-1.5 font-mono text-xs">{c.orderNumber}</td>
                    <td className="px-2 py-1.5 text-right">{metre(c.quantity)}</td>
                    <td className="px-2 py-1.5 text-right">{metre(c.shippedQty)}</td>
                    <td className="px-2 py-1.5 text-xs">
                      {orderStatusLabels[c.orderStatus] ?? c.orderStatus}
                      {c.manualClosed && <span className="text-muted-foreground"> (elle kapatıldı)</span>}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <Button
                        size="sm"
                        variant={value === c.orderLineId ? "default" : "outline"}
                        aria-label={`${c.orderNumber} seç`}
                        onClick={() => {
                          onPick(row.allocationId, c.orderLineId);
                          onOpenChange(false);
                        }}
                      >
                        {value === c.orderLineId ? "Seçili" : "Bunu seç"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
