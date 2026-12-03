// Ekstreden cariye tek tık: cari kartının "Özet" sekmesini (son siparişler, açık siparişler,
// sevk edilenler, iadeler, en çok alınan) aynı bileşenle pencerede açar — ikinci özet yazılmaz.
// Bölüm izinleri `CustomerSummaryTab` içinde; izni olmayan bölüm çizilmez.
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CustomerSummaryTab } from "@/pages/Customers/summary/CustomerSummaryTab";

export interface CustomerSummaryTarget {
  customerId: string;
  label: string;
}

export function CustomerSummaryDialog({ target, onClose }: { target: CustomerSummaryTarget | null; onClose: () => void }) {
  return (
    <Dialog open={target !== null} onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{target?.label ?? ""}</DialogTitle>
          <DialogDescription>Cari özeti — son siparişler, açık siparişler, sevk edilenler ve iadeler.</DialogDescription>
        </DialogHeader>
        {target ? <CustomerSummaryTab customerId={target.customerId} /> : null}
      </DialogContent>
    </Dialog>
  );
}
