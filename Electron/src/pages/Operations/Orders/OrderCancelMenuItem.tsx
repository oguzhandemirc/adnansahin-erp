import { Ban } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import type { Order } from "./types";
import { resolveMenuTargets } from "./bulk-cancel";

interface Props {
  /** Sağ tıklanan satır. */
  order: Order;
  /**
   * Seçili satırlar — menü AÇILIRKEN okunur (fonksiyon). `DataTable` satırı
   * memo'lu; seçim render anında yakalansaydı bayat kalabilirdi. Menü içeriği
   * yalnız açılınca mount olur, o an okunan seçim günceldir.
   */
  getSelected: () => Order[];
  onCancel: (targets: Order[]) => void;
}

/**
 * Satır menüsündeki "İptal et". Sağ tıklanan satır seçimin içindeyse eylem TÜM
 * seçime uygulanır ("Seçili N siparişi iptal et"); dışındaysa yalnız o satıra.
 */
export function OrderCancelMenuItem({ order, getSelected, onCancel }: Props) {
  const targets = resolveMenuTargets(order, getSelected());
  const bulk = targets.length > 1;
  // Tekil: tamamlanmış/iptal satırda öğe çizilmez (bugünkü davranış). Toplu:
  // engelli olanlar onay diyaloğunda nedeniyle ayrı listelenir.
  if (!bulk && (order.status === "COMPLETED" || order.status === "CANCELLED")) return null;
  return (
    <ContextMenuItem
      onSelect={() => onCancel(targets)}
      className="text-destructive focus:text-destructive"
    >
      <Ban /> {bulk ? `Seçili ${targets.length} siparişi iptal et` : "İptal et"}
    </ContextMenuItem>
  );
}
