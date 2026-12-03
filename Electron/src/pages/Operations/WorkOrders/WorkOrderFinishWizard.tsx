import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";
import { reasonPresetService } from "@/pages/ReasonPresets/service";
import { workOrderService } from "./service";
import { ChoiceButton, FinishFreeReasonStep, FinishReasonStep, type PickedReason } from "./FinishReasonStep";
import { FinishRollsStep } from "./FinishRollsStep";
import {
  allDecided,
  buildFinishPayload,
  defaultChoices,
  finishErrorCode,
  finishErrorMessage,
  FINISH_REASON_SUGGESTIONS,
  hasTransfer,
  metersComplete,
  stepsFor,
  summaryLines,
  type FinishMode,
  type FinishPreview,
  type FinishStep,
  type GroupChoices,
  type MeterInputs,
  type RollOverrides,
} from "./finish-wizard";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workOrderId: string | null;
  workOrderNumber?: string;
  /** Bitirme başarılı olunca (pencere kendini kapatır). */
  onFinished?: () => void;
}

/**
 * "İş emrini bitir" — iptal ve kapatmanın TEK kapısı (2026-12-03). Onboarding gibi:
 * her adımda tek soru, büyük seçenekler; seçince sonraki adıma geçer. Toplar nerede
 * olursa olsun (istasyon / fason) grup grup karar alınır; sunucu tek önizlemeyle
 * aynı sınıflayıcıyı kullanır.
 */
export function WorkOrderFinishWizard({
  open,
  onOpenChange,
  workOrderId,
  workOrderNumber,
  onFinished,
}: Props) {
  const qc = useQueryClient();
  const [step, setStep] = useState<FinishStep | null>(null);
  const [mode, setMode] = useState<FinishMode | null>(null);
  const [choices, setChoices] = useState<GroupChoices>({});
  const [overrides, setOverrides] = useState<RollOverrides>({});
  const [meters, setMeters] = useState<MeterInputs>({});
  const [keepOrderLink, setKeepOrderLink] = useState<boolean | null>(null);
  const [scrapReason, setScrapReason] = useState<PickedReason | null>(null);
  const [cancelReason, setCancelReason] = useState<PickedReason | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  const previewQ = useQuery({
    queryKey: ["work-order-finish-preview", workOrderId],
    queryFn: () => workOrderService.getFinishPreview(workOrderId as string),
    enabled: open && Boolean(workOrderId),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const preview: FinishPreview | undefined = previewQ.data?.data;

  const presetsQ = useQuery({
    queryKey: ["reason-presets", "finish"],
    queryFn: () => reasonPresetService.list(false),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const presetsOf = (kind: "ROLL_SCRAP" | "ROLL_CANCEL") =>
    (presetsQ.data ?? []).filter((p) => p.kind === kind).sort((a, b) => a.sortOrder - b.sortOrder);
  const scrapPresets = presetsOf("ROLL_SCRAP");
  const cancelPresets = presetsOf("ROLL_CANCEL");

  // Her açılışta / başka iş emrinde sıfırdan.
  useEffect(() => {
    if (!open) return;
    setStep(null);
    setMode(null);
    setChoices({});
    setOverrides({});
    setMeters({});
    setKeepOrderLink(null);
    setScrapReason(null);
    setCancelReason(null);
    setReason(null);
  }, [open, workOrderId]);

  // Önizleme geldi/yenilendi: üretim yoksa yol iptaldir; yeni grup varsayılanını alır,
  // artık olmayan grubun ve topun kararı düşer.
  const effMode: FinishMode | null = preview?.noProduction ? "CANCEL" : mode;
  useEffect(() => {
    if (!preview || !effMode) return;
    const defs = defaultChoices(preview.groups, effMode);
    setChoices((prev) => Object.fromEntries(Object.keys(defs).map((k) => [k, prev[k] ?? defs[k]!])));
    const alive = new Set(preview.groups.flatMap((g) => g.rollIds));
    setOverrides((prev) => Object.fromEntries(Object.entries(prev).filter(([rid]) => alive.has(rid))));
  }, [preview, effMode]);

  const steps = useMemo(
    () => (preview ? stepsFor(preview, choices, overrides) : []),
    [preview, choices, overrides],
  );
  const current: FinishStep | undefined = step && steps.includes(step) ? step : steps[0];
  const idx = current ? steps.indexOf(current) : 0;
  const goNext = () => setStep(steps[idx + 1] ?? current ?? null);
  const goBack = () => setStep(steps[idx - 1] ?? current ?? null);

  const chooseMode = (m: FinishMode) => {
    if (m !== mode) {
      setChoices({});
      setOverrides({});
    }
    setMode(m);
    setStep(steps[idx + 1] ?? null);
  };

  const finishMut = useMutation({
    mutationFn: () =>
      workOrderService.finish(
        workOrderId as string,
        buildFinishPayload({
          mode: effMode as FinishMode,
          preview: preview as FinishPreview,
          choices,
          overrides,
          reason: reason ?? "",
          reasonCode: cancelReason?.code ?? null,
          scrapReasonCode: scrapReason?.code ?? null,
          scrapReasonText: scrapReason?.text ?? null,
          keepOrderLink: keepOrderLink ?? undefined,
          meters,
        }),
      ),
    onSuccess: (res) => {
      toast.success(res.message ?? (effMode === "CLOSE" ? "İş emri kapatıldı." : "İş emri iptal edildi."));
      void qc.invalidateQueries({ queryKey: ["work-orders"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      void qc.invalidateQueries({ queryKey: ["rolls"] });
      if (workOrderId) {
        void qc.invalidateQueries({ queryKey: ["work-order-detail", workOrderId] });
        void qc.invalidateQueries({ queryKey: ["work-order-branches", workOrderId] });
      }
      onFinished?.();
      onOpenChange(false);
    },
    onError: (err) => {
      if (finishErrorCode(err) === "FINISH_SCOPE_CHANGED") {
        toast.info("Toplar değişmiş — liste yenilendi.");
        void previewQ.refetch();
        setStep("rolls");
        return;
      }
      toast.error(finishErrorMessage(err));
    },
  });

  const title = workOrderNumber ?? preview?.workOrderNumber;
  // Ölçülmemiş top ham stoğa dönüyorsa metresi girilmeden ilerlenmez ve bitirilmez.
  const metersOk = Boolean(preview && metersComplete(preview.groups, choices, overrides, meters));
  const showTransferLink = Boolean(
    preview && effMode === "CLOSE" && hasTransfer(preview.groups, choices, overrides),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 space-y-2 border-b px-6 py-4">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            İş emrini bitir
            {title && (
              <span className="whitespace-nowrap font-mono text-sm text-muted-foreground">{title}</span>
            )}
          </DialogTitle>
          <DialogDescription className="sr-only">Adım adım iş emrini kapat ya da iptal et.</DialogDescription>
          {steps.length > 1 && <StepDots count={steps.length} index={idx} />}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {previewQ.isLoading || !preview ? (
            previewQ.isError ? (
              <div className="space-y-2 text-sm">
                <div className="font-medium text-destructive">Yüklenemedi.</div>
                <Button type="button" size="sm" onClick={() => void previewQ.refetch()}>
                  Yeniden dene
                </Button>
              </div>
            ) : (
              <Skeleton className="h-32 w-full" />
            )
          ) : current === "mode" ? (
            <ModeStep preview={preview} onPick={chooseMode} />
          ) : current === "rolls" && effMode ? (
            <FinishRollsStep
              mode={effMode}
              groups={preview.groups}
              untouched={preview.untouched}
              choices={choices}
              overrides={overrides}
              onChoice={(key, c) => setChoices((prev) => ({ ...prev, [key]: c }))}
              onOverride={(rid, d) =>
                setOverrides((prev) => {
                  const next = { ...prev };
                  if (d?.action) next[rid] = { ...d, action: d.action };
                  else delete next[rid];
                  return next;
                })
              }
              meters={meters}
              onMeter={(rid, text) => setMeters((prev) => ({ ...prev, [rid]: text }))}
              keepOrderLink={keepOrderLink ?? preview.orderLinked}
              onKeepOrderLink={setKeepOrderLink}
              showTransferLink={showTransferLink}
            />
          ) : current === "scrapReason" ? (
            <FinishReasonStep
              key="scrap"
              question="Fire neden?"
              presets={scrapPresets}
              value={scrapReason}
              addOther={!scrapPresets.some((p) => p.requiresText)}
              onPick={(r) => {
                setScrapReason(r);
                goNext();
              }}
            />
          ) : current === "cancelReason" ? (
            <FinishReasonStep
              key="cancel"
              question="Hatalı kayıt neden?"
              presets={cancelPresets}
              value={cancelReason}
              addOther={!cancelPresets.some((p) => p.requiresText)}
              onPick={(r) => {
                setCancelReason(r);
                goNext();
              }}
            />
          ) : current === "reason" ? (
            <FinishFreeReasonStep
              key="reason"
              question={effMode === "CLOSE" ? "Neden kapatılıyor?" : "Neden iptal ediliyor?"}
              suggestions={FINISH_REASON_SUGGESTIONS}
              value={reason ?? typedText(cancelReason, cancelPresets)}
              onSubmit={(t) => {
                setReason(t);
                goNext();
              }}
            />
          ) : current === "summary" && effMode ? (
            <SummaryStep
              lines={summaryLines(effMode, preview.groups, choices, overrides)}
              untouched={preview.untouched.count}
              reason={reason ?? ""}
            />
          ) : null}
        </div>

        {(idx > 0 || current === "rolls" || current === "summary") && (
          <div className="flex shrink-0 items-center gap-2 border-t px-6 py-3">
            {idx > 0 && (
              <Button
                type="button"
                className="bg-slate-500 text-white hover:bg-slate-600"
                onClick={goBack}
                disabled={finishMut.isPending}
              >
                Geri
              </Button>
            )}
            <span className="flex-1" />
            {current === "rolls" && (
              <Button
                type="button"
                disabled={!preview || !allDecided(preview.groups, choices) || !metersOk}
                onClick={goNext}
              >
                İleri
              </Button>
            )}
            {current === "summary" && (
              <Button
                type="button"
                variant="destructive"
                disabled={finishMut.isPending || !reason || !metersOk}
                onClick={() => finishMut.mutate()}
              >
                {finishMut.isPending ? "İşleniyor…" : effMode === "CLOSE" ? "Kapat" : "İptal et"}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Hatalı kayıt sebebinde elle yazılan metin (Diğer / metin isteyen kod) genel sebebe ön dolar:
 * sunucu topun metnine genel sebebi yazar, yazılan açıklama kaybolmasın.
 */
function typedText(r: PickedReason | null, presets: { code: string; requiresText: boolean }[]): string {
  if (!r) return "";
  const typed = r.code === null || presets.some((p) => p.code === r.code && p.requiresText);
  return typed ? r.text : "";
}

/** Seçilemeyen yolun düğmesi ÇİZİLMEZ; nedeni sorunun yanındaki ⓘ içinde. */
function ModeStep({ preview, onPick }: { preview: FinishPreview; onPick: (m: FinishMode) => void }) {
  const blocked = [
    !preview.canClose && preview.closeBlockReason,
    !preview.canCancel && preview.cancelBlockReason,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-1 text-base font-semibold">
        Üretim bitti mi?
        {blocked && <InfoHint text={blocked} />}
      </h3>
      <div
        className={cn("grid gap-3", preview.canClose && preview.canCancel ? "grid-cols-2" : "grid-cols-1")}
      >
        {preview.canClose && (
          <ChoiceButton
            className="min-h-20 bg-success text-base hover:bg-success/90"
            onClick={() => onPick("CLOSE")}
          >
            Bitti
          </ChoiceButton>
        )}
        {preview.canCancel && (
          <ChoiceButton
            className="min-h-20 bg-warning text-base hover:bg-warning/90"
            onClick={() => onPick("CANCEL")}
          >
            Vazgeçildi
          </ChoiceButton>
        )}
      </div>
    </div>
  );
}

function SummaryStep({ lines, untouched, reason }: { lines: string[]; untouched: number; reason: string }) {
  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">Onayla</h3>
      <ul className="space-y-1 text-sm" data-testid="finish-summary">
        {lines.length === 0 && <li>Karar bekleyen top yok</li>}
        {lines.map((l) => (
          <li key={l} className="font-medium">
            {l}
          </li>
        ))}
        {untouched > 0 && <li className="text-muted-foreground">Üretilen {untouched} top · dokunulmaz</li>}
      </ul>
      <div className="border-t pt-2 text-sm text-muted-foreground">Sebep: {reason}</div>
    </div>
  );
}

function StepDots({ count, index }: { count: number; index: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Adım ${index + 1} / ${count}`} role="img">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 rounded-full transition-all",
            i === index
              ? "w-6 bg-primary"
              : i < index
                ? "w-1.5 bg-primary/60"
                : "w-1.5 bg-muted-foreground/30",
          )}
        />
      ))}
    </div>
  );
}
