import { Ban, Flag } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { resolveMenuTargets } from "@/lib/bulk-run";
import type { WorkOrder } from "./types";
import { localWoCancelBlock } from "./bulk-cancel";

interface Props {
  /** Sağ tıklanan satır. */
  workOrder: WorkOrder;
  /**
   * Seçili satırlar — menü AÇILIRKEN okunur (fonksiyon). `DataTable` satırı
   * memo'lu; seçim render anında yakalansaydı bayat kalabilirdi.
   */
  getSelected: () => WorkOrder[];
  onCancel: (targets: WorkOrder[]) => void;
}

/**
 * Satır menüsündeki "İş emrini bitir" (tekil → sihirbaz). Sağ tıklanan satır seçimin içindeyse eylem TÜM
 * seçime uygulanır ("Seçili N iş emrini iptal et"); dışındaysa yalnız o satıra.
 */
export function WorkOrderCancelMenuItem({ workOrder, getSelected, onCancel }: Props) {
  const targets = resolveMenuTargets(workOrder, getSelected());
  const bulk = targets.length > 1;
  // Tekil: tamamlanmış/iptal/devredilmiş satırda öğe çizilmez (bugünkü davranış).
  // Toplu: engelli olanlar onay diyaloğunda nedeniyle ayrı listelenir.
  if (!bulk && localWoCancelBlock(workOrder)) return null;
  return (
    <ContextMenuItem onSelect={() => onCancel(targets)} className="text-destructive focus:text-destructive">
      {bulk ? <Ban /> : <Flag />} {bulk ? `Seçili ${targets.length} iş emrini iptal et` : "İş emrini bitir"}
    </ContextMenuItem>
  );
}
