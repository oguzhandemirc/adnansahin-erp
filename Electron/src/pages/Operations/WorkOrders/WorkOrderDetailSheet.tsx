import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { ConfirmDialog } from "@/components/forms/ConfirmDialog";
import { workOrderStatusLabels, workOrderTypeLabels } from "@/types/enums";
import { workOrderService } from "./service";
import { WorkOrderDocumentsDialog } from "./WorkOrderDocumentsDialog";
import { WorkOrderEventsSheet } from "./WorkOrderEventsSheet";
import { TravelerCardPrintDialog } from "./TravelerCardPrintDialog";
import { FasonSevkPrintDialog } from "./FasonSevkPrintDialog";
import { WorkOrderFinishWizard } from "./WorkOrderFinishWizard";
import { LinkOrderDialog } from "./LinkOrderDialog";
import { useChangeTarget, WorkOrderChangeTargetDialog } from "./WorkOrderChangeTarget";
import { FasonReceiveDialog } from "./FasonReceiveDialog";
import { WorkOrderSheetActions } from "./WorkOrderSheetActions";
import { V3Section } from "./detail-v3/V3Section";
import { SheetKunye } from "./detail-v3/SheetKunye";
import { RouteStepline } from "./detail-v3/RouteStepline";
import { PlanningNoteCard } from "./detail-v3/PlanningNoteCard";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import "./detail-v3/work-order-detail-v3.css";
import type { WorkOrder } from "./types";

interface Props {
  workOrder: WorkOrder | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Düzenle butonuna basıldığında parent'a tam (zenginleştirilmiş) WO geçer. */
  onEdit?: (wo: WorkOrder) => void;
}

/** İş emri statüsü → v3 `.pill` ton sınıfı. */
const STATUS_PILL: Record<string, string> = {
  PLANNED: "neutral",
  IN_PROGRESS: "run",
  COMPLETED: "ok",
  CANCELLED: "bad",
};

/**
 * İş emri yan paneli (2026-12-03 sadeleştirme, sipariş paneliyle aynı kalıp). Sıra SABİT:
 *   başlık (no + durum hapı)
 *   → künye tablosu: kimlik (müşteri, sipariş, parti, kumaş/renk/en…) · miktar (sipariş,
 *     giren, üretilen, sevk, açık) · durum/tarih (fasonda, oluşturma, başlama, termin, kapanış)
 *   → rota & istasyonlar → planlama notu
 *   → altta yapışık eylem şeridi (Detayı aç · Belgeler · İş emrini bitir + Diğer işlemler).
 * Her bilgi BİR kez; açıklamalar ⓘ arkasında. Derin içerik "Detayı aç" ile tam sayfada.
 */
export function WorkOrderDetailSheet({ workOrder, open, onOpenChange, onEdit }: Props) {
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [linkOrderOpen, setLinkOrderOpen] = useState(false);
  const [fasonReceiveOpen, setFasonReceiveOpen] = useState(false);
  const changeTarget = useChangeTarget();
  const [travelerCardOpen, setTravelerCardOpen] = useState(false);
  const [printDispatchId, setPrintDispatchId] = useState<string | null>(null);
  const [inProgressConfirmOpen, setInProgressConfirmOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const openTarget = useOpenTarget();

  const detail = useQuery({
    queryKey: ["work-order-detail", workOrder?.id],
    queryFn: () => workOrderService.getById(workOrder!.id),
    enabled: open && Boolean(workOrder?.id),
    // Detay paneli her açılışta refetch atmaz; mutation sonrası
    // `invalidateQueries(['work-order-detail', id])` ile tazelenir.
    staleTime: 60_000,
  });

  // Detay ucu parti/müşteri özetini taşımaz — liste satırındaki değer korunur.
  const fetched = detail.data?.data;
  const wo: WorkOrder | null = fetched
    ? {
        ...fetched,
        batches: fetched.batches ?? workOrder?.batches,
        customers: fetched.customers ?? workOrder?.customers,
      }
    : workOrder;

  const sortedSteps = useMemo(
    () => (wo?.steps ? [...wo.steps].sort((a, b) => a.stepSequence - b.stepSequence) : []),
    [wo?.steps],
  );
  const hasWip = sortedSteps.some((s) => (s.currentRolls?.count ?? 0) > 0);
  const canEdit = Boolean(wo && onEdit && (wo.status === "PLANNED" || wo.status === "IN_PROGRESS"));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-2xl">
        {/* A11y için gerçek başlık (Radix Dialog Title/Description) — görünmez;
            görünür kurumsal başlık aşağıda .sheet-head içinde. */}
        <SheetHeader className="sr-only">
          <SheetTitle>{wo?.workOrderNumber ?? "İş Emri"}</SheetTitle>
          <SheetDescription>{wo ? workOrderTypeLabels[wo.type] : "Yükleniyor"}</SheetDescription>
        </SheetHeader>

        <div className="wo-v3 sheet flex min-h-full flex-col">
          <div className="sheet-wrap flex-1">
            {detail.isLoading && !workOrder && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div className="card" style={{ height: "72px" }} />
                <div className="card" style={{ height: "160px" }} />
              </div>
            )}

            {wo && (
              <div className="space-y-4">
                <div className="sheet-id">
                  <span className="wonum mono whitespace-nowrap">{wo.workOrderNumber}</span>
                  <span className={`pill ${STATUS_PILL[wo.status] ?? "neutral"} whitespace-nowrap`}>
                    <span className="dot" />
                    {workOrderStatusLabels[wo.status]}
                  </span>
                </div>

                <SheetKunye wo={wo} onBeforeOpen={() => onOpenChange(false)} />

                {sortedSteps.length > 0 && (
                  <V3Section title="Rota & İstasyonlar" active={hasWip}>
                    <RouteStepline steps={sortedSteps} />
                  </V3Section>
                )}

                <V3Section title="Planlama Notu">
                  <PlanningNoteCard workOrderId={wo.id} />
                </V3Section>
              </div>
            )}
          </div>

          {wo && (
            <WorkOrderSheetActions
              wo={wo}
              canEdit={canEdit}
              onOpenDetail={(e) => {
                onOpenChange(false);
                openTarget(`/operations/work-orders/${wo.id}`, e);
              }}
              onEdit={() => {
                if (wo.status === "IN_PROGRESS") setInProgressConfirmOpen(true);
                else onEdit?.(wo);
              }}
              onDocuments={() => setDocumentsOpen(true)}
              onEvents={() => setEventsOpen(true)}
              onLinkOrder={() => setLinkOrderOpen(true)}
              onChangeColor={() => changeTarget.open("color")}
              onChangeWidth={() => changeTarget.open("width")}
              onFasonReceive={() => setFasonReceiveOpen(true)}
              onFinish={() => setFinishOpen(true)}
              onSuggestColor={changeTarget.suggestColor}
            />
          )}
        </div>

        <WorkOrderEventsSheet workOrder={eventsOpen && wo ? wo : null} onClose={() => setEventsOpen(false)} />

        <WorkOrderDocumentsDialog
          open={documentsOpen}
          onOpenChange={setDocumentsOpen}
          workOrderId={wo?.id}
          onPrintTravelerCard={() => {
            setDocumentsOpen(false);
            setTravelerCardOpen(true);
          }}
          onPrintDispatch={(id) => {
            setDocumentsOpen(false);
            setPrintDispatchId(id);
          }}
        />

        {wo && (
          <>
            <FasonReceiveDialog open={fasonReceiveOpen} onOpenChange={setFasonReceiveOpen} workOrderId={wo.id} />
            <LinkOrderDialog
              open={linkOrderOpen}
              onOpenChange={setLinkOrderOpen}
              workOrderId={wo.id}
              workOrderNumber={wo.workOrderNumber}
              targetItemId={wo.targetItemId}
              targetItemName={wo.targetItem?.name ?? null}
              targetColorId={wo.targetColorId}
              targetColorName={wo.targetColor?.name ?? null}
              targetWidth={wo.width}
              allocation={wo.allocation}
            />
            <WorkOrderChangeTargetDialog wo={wo} state={changeTarget} />
          </>
        )}

        <TravelerCardPrintDialog workOrder={wo ?? null} open={travelerCardOpen} onOpenChange={setTravelerCardOpen} />

        <FasonSevkPrintDialog
          dispatchId={printDispatchId}
          open={Boolean(printDispatchId)}
          onOpenChange={(o) => !o && setPrintDispatchId(null)}
        />

        <WorkOrderFinishWizard
          open={finishOpen}
          onOpenChange={setFinishOpen}
          workOrderId={wo?.id ?? null}
          workOrderNumber={wo?.workOrderNumber}
          onFinished={() => onOpenChange(false)}
        />

        <ConfirmDialog
          open={inProgressConfirmOpen}
          onOpenChange={setInProgressConfirmOpen}
          title="Üretim devam ediyor"
          description="Bu iş emri şu an üretimde. Yapacağın değişiklikler bağlı rulolara ve istasyon adımlarına yansıyabilir. Devam edilsin mi?"
          confirmLabel="Devam Et"
          cancelLabel="Vazgeç"
          destructive
          onConfirm={() => {
            if (wo && onEdit) onEdit(wo);
            setInProgressConfirmOpen(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
