import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTabsStore } from "@/store/tabs";

/** Sunucu önizleme alanı `allocationCorrected` (tek tanım: allocation-corrected-mark.helper.ts). */
export interface AllocationCorrectedMark {
  count: number;
  lastAt: string;
  /** `shipping.preferWorkOrderOrder` açık — metre iş emri siparişine yazılır, uyarı gerekmez. */
  workOrderPriorityOn: boolean;
}

export const ALLOCATION_REPAIR_PATH = "/operations/allocation-repair";

/**
 * ELLE SİPARİŞ DÜZELTMESİ UYARISI (2026-12-03) — storno ve "Onar" önizlemesinde.
 *
 * Düzeltilmiş sevkiyatın tahsisi yeniden yazılırsa (storno + yeniden sevk, onarım)
 * FIFO metreyi eski siparişe döndürebilir. Kullanıcı kararı: ENGEL YOK — yalnız uyar ve
 * doğru ekrana yönlendir; onay düğmesi KAPANMAZ. İş emri önceliği açıksa gösterilmez.
 */
export function AllocationCorrectedWarning({
  mark,
  showLink = true,
}: {
  mark: AllocationCorrectedMark | null | undefined;
  /** Zaten Sevk Tahsis Onarımı sayfasındaysak bağlantı gereksiz. */
  showLink?: boolean;
}) {
  const openTab = useTabsStore((s) => s.openTab);
  if (!mark || mark.workOrderPriorityOn) return null;
  return (
    <div
      role="alert"
      data-testid="allocation-corrected-warning"
      className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-1.5">
        <p>
          Bu sevkiyatta elle sipariş düzeltmesi yapılmıştı. İşlemden sonra metre eski siparişe
          dönebilir; <strong>Sevk Tahsis Onarımı → Yanlış siparişe sayılan</strong> sekmesinden
          kontrol edin.
        </p>
        {showLink && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => openTab(ALLOCATION_REPAIR_PATH, { state: { tab: "misallocated" } })}
          >
            Sevk Tahsis Onarımı’nı aç
          </Button>
        )}
      </div>
    </div>
  );
}
