import { useState, type MouseEvent } from "react";
import {
  ChevronUp,
  FileText,
  Flag,
  History,
  Link2,
  Maximize2,
  PackageCheck,
  PackagePlus,
  Palette,
  Pencil,
  Ruler,
  Split,
  Unlink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { AddBatchDialog } from "./AddBatchDialog";
import { AllocateOrderLinksDialog } from "./AllocateOrderLinksDialog";
import { UnlinkOrderLinksDialog } from "./UnlinkOrderLinksDialog";
import { canShowAllocate } from "./order-allocation";
import { canShowUnlinkOrders } from "./unlink-order-links";
import { canFinishWorkOrder } from "./finish-wizard";
import { canShowFasonReceive, canShowLinkOrder } from "./work-order-actions";
import type { WorkOrder } from "./types";

interface Props {
  wo: WorkOrder;
  /** Düzenle yalnız üst bileşen `onEdit` verdiyse. */
  canEdit: boolean;
  onOpenDetail: (e: MouseEvent) => void;
  onEdit: () => void;
  onDocuments: () => void;
  onEvents: () => void;
  onLinkOrder: () => void;
  onChangeColor: () => void;
  onChangeWidth: () => void;
  onFasonReceive: () => void;
  onFinish: () => void;
  onSuggestColor: (colorId: string) => void;
}

const OPEN = new Set(["PLANNED", "IN_PROGRESS"]);

/** Hangi ikincil işlem bu durumda anlamlı — çizilmeyen düğme yok sayılır. */
export function sheetMenuItems(
  wo: Pick<WorkOrder, "status" | "steps" | "orderLinks">,
  canEdit: boolean,
  perms: { has: (p: string) => boolean; hasAny: (p: string[]) => boolean },
): string[] {
  const write = perms.has("workorder:write");
  const open = OPEN.has(wo.status);
  const items: string[] = [];
  if (canEdit && write) items.push("edit");
  if (canShowLinkOrder(wo, perms.has)) items.push("link");
  if (write && open) items.push("color", "width");
  if (canShowFasonReceive(wo, perms.has)) items.push("fason");
  if (canShowUnlinkOrders(wo, perms.hasAny)) items.push("unlink");
  // Paylaştır tam sayfa başlıkla AYNI kural: tamamlanmışta da açık, yalnız iptal/devredilmişte yok.
  if (canShowAllocate(wo, perms.has)) items.push("allocate");
  if (write && open) items.push("batch");
  items.push("events");
  return items;
}

/**
 * Yan panelin altına yapışık eylem şeridi (2026-12-03): üç dolu ana düğme — Detayı Aç ·
 * Belgeler · İş emrini bitir — gerisi "Diğer işlemler" menüsünde. Duruma uymayan işlem
 * menüye hiç girmez.
 */
export function WorkOrderSheetActions(p: Props) {
  const { wo } = p;
  const { hasPermission, hasAnyPermission } = useRoleAccess();
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [allocateOpen, setAllocateOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const items = sheetMenuItems(wo, p.canEdit, { has: hasPermission, hasAny: hasAnyPermission });
  const canFinish = canFinishWorkOrder(wo) && hasPermission("workorder:write");

  return (
    <>
      <div
        className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 border-t bg-background px-5 py-3"
        data-testid="wo-sheet-actions"
      >
        <Button
          type="button"
          size="sm"
          className="gap-1.5 shadow-sm"
          title="Sol tık: bu sekmede · Shift/Ctrl+tık: yeni sekmede"
          onClick={p.onOpenDetail}
        >
          <Maximize2 className="h-3.5 w-3.5" /> Detayı aç
        </Button>
        <Button
          type="button"
          size="sm"
          className="gap-1.5 bg-amber-500 text-white shadow-sm hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500"
          onClick={p.onDocuments}
        >
          <FileText className="h-3.5 w-3.5" /> Belgeler
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" className="gap-1.5 bg-slate-600 text-white shadow-sm hover:bg-slate-700">
              Diğer işlemler <ChevronUp className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start">
            {items.includes("edit") && (
              <DropdownMenuItem onSelect={p.onEdit}>
                <Pencil /> Düzenle
                {wo.status === "IN_PROGRESS" && <span className="text-warning">⚠</span>}
              </DropdownMenuItem>
            )}
            {items.includes("link") && (
              <DropdownMenuItem onSelect={p.onLinkOrder}>
                <Link2 /> Sipariş bağla
              </DropdownMenuItem>
            )}
            {items.includes("unlink") && (
              <DropdownMenuItem onSelect={() => setUnlinkOpen(true)}>
                <Unlink /> Sipariş bağını kopar
              </DropdownMenuItem>
            )}
            {items.includes("allocate") && (
              <DropdownMenuItem onSelect={() => setAllocateOpen(true)}>
                <Split /> Paylaştır
              </DropdownMenuItem>
            )}
            {items.includes("color") && (
              <DropdownMenuItem onSelect={p.onChangeColor}>
                <Palette /> Rengi değiştir
              </DropdownMenuItem>
            )}
            {items.includes("width") && (
              <DropdownMenuItem onSelect={p.onChangeWidth}>
                <Ruler /> Eni değiştir
              </DropdownMenuItem>
            )}
            {items.includes("fason") && (
              <DropdownMenuItem onSelect={p.onFasonReceive}>
                <PackageCheck /> Fason kabul
              </DropdownMenuItem>
            )}
            {items.includes("batch") && (
              <DropdownMenuItem onSelect={() => setBatchOpen(true)}>
                <PackagePlus /> Parti ekle
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={p.onEvents}>
              <History /> Hareketler
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canFinish && (
          <Button type="button" size="sm" variant="destructive" className="ml-auto gap-1.5" onClick={p.onFinish}>
            <Flag className="h-3.5 w-3.5" /> İş emrini bitir
          </Button>
        )}
      </div>

      <UnlinkOrderLinksDialog
        open={unlinkOpen}
        onOpenChange={setUnlinkOpen}
        workOrder={wo}
        onSuggestColor={p.onSuggestColor}
      />
      <AllocateOrderLinksDialog open={allocateOpen} onOpenChange={setAllocateOpen} workOrder={wo} />
      <AddBatchDialog open={batchOpen} onOpenChange={setBatchOpen} wo={wo} />
    </>
  );
}
