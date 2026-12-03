import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoHint } from "@/components/ui/info-hint";
import { Textarea } from "@/components/ui/textarea";
import { bulkCancelSummaryOf, runSequential, type BulkRunResult } from "@/lib/bulk-run";
import { workOrderService } from "./service";
import type { WorkOrder } from "./types";
import { CANCEL_REASON_PRESETS, MIN_REASON_LENGTH } from "./cancelDecisions";
import { bulkRollDestination, loadWoPlan, type WoBlocked, type WoPlanned } from "./bulk-cancel";
import { WorkOrderBulkCancelPlanItem } from "./WorkOrderBulkCancelPlanItem";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** İptal hedefi — seçimdeki sırayla. */
  workOrders: WorkOrder[];
  /** Koşu bittiğinde (başarılı/başarısız fark etmez) — seçim temizlenir. */
  onDone?: () => void;
}

const summary = (ok: number, fail: number) => bulkCancelSummaryOf("iş emri", ok, fail);

/**
 * Önizleme + sıralı koşu. Tekil `POST /work-orders/:id/cancel` SIRAYLA çağrılır;
 * hata diğerlerini durdurmaz, sonunda özet gösterilir.
 */
function useWoBulkCancel(open: boolean, wos: WorkOrder[], onDone?: () => void) {
  const qc = useQueryClient();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<BulkRunResult<WoPlanned>[] | null>(null);
  const ids = useMemo(() => wos.map((w) => w.id), [wos]);
  const planQuery = useQuery({
    queryKey: ["work-order-bulk-cancel-preview", ids],
    queryFn: () => loadWoPlan(wos),
    // Koşu başlayınca/sonuç ekranında plan DONAR: pencere odağıyla yeniden çekilen plan
    // az önce iptal edilenleri "iptal edilemedi" kovasına atıyordu (inceleme 2026-12-03).
    enabled: open && wos.length > 0 && !running && results == null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 0,
    gcTime: 0,
  });
  const plan = planQuery.data;

  const run = async (reason: string) => {
    if (!plan || plan.planned.length === 0) return;
    setRunning(true);
    setProgress(0);
    // Gövde yalnız gerekçe: tekil diyalogda topa dokunmadan iptal etmekle aynı.
    const out = await runSequential(
      plan.planned,
      (p) => workOrderService.cancelWithDecisions(p.wo.id, { reason }, { quiet: true }),
      setProgress,
    );
    setRunning(false);
    setResults(out);
    const ok = out.filter((r) => r.ok).length;
    const failed = out.length - ok + plan.blocked.length;
    if (failed === 0) toast.success(summary(ok, failed));
    else toast.warning(summary(ok, failed));
    void qc.invalidateQueries({ queryKey: ["work-orders"] });
    void qc.invalidateQueries({ queryKey: ["orders"] });
    onDone?.();
  };
  const reset = () => {
    setResults(null);
    setProgress(0);
  };
  return { ids, planQuery, plan, running, progress, results, run, reset };
}

function WoLabel({ wo }: { wo: WorkOrder }) {
  return <span className="font-mono font-semibold">{wo.workOrderNumber}</span>;
}

function PlanList({ planned, blocked }: { planned: WoPlanned[]; blocked: WoBlocked[] }) {
  const totalRolls = planned.reduce((s, p) => s + p.rollCount, 0);
  const toStock = planned.reduce((s, p) => s + p.rolls.filter((r) => bulkRollDestination(r) === "STOCK").length, 0);
  const truncated = planned.some((p) => p.rollsTruncated);
  return (
    <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1 text-sm">
      <section data-testid="wo-bulk-cancel-planned">
        <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium">İptal edilecek ({planned.length})</span>
          {planned.length > 0 && (
            <span className="text-xs text-muted-foreground" data-testid="wo-bulk-cancel-total">
              Toplam {totalRolls} top{!truncated && ` · ${toStock} ham stoğa döner`}
            </span>
          )}
        </div>
        {planned.length === 0 && <div className="text-muted-foreground">İptal edilebilecek iş emri yok.</div>}
        <ul className="space-y-1">
          {planned.map((p) => (
            <WorkOrderBulkCancelPlanItem key={p.wo.id} item={p} />
          ))}
        </ul>
      </section>
      {blocked.length > 0 && (
        <section data-testid="wo-bulk-cancel-blocked">
          <div className="mb-1 font-medium text-destructive">İptal edilemeyecek ({blocked.length})</div>
          <ul className="space-y-1">
            {blocked.map((b) => (
              <li key={b.wo.id} className="rounded border border-destructive/30 bg-destructive/5 px-2 py-1">
                <WoLabel wo={b.wo} />
                <div className="text-xs">{b.reason}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ResultList({ results, blocked }: { results: BulkRunResult<WoPlanned>[]; blocked: WoBlocked[] }) {
  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  return (
    <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1 text-sm" data-testid="wo-bulk-cancel-result">
      <div className="font-medium">{summary(ok.length, failed.length + blocked.length)}</div>
      <ul className="space-y-1">
        {ok.map((r) => (
          <li key={r.item.wo.id} className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <WoLabel wo={r.item.wo} />
          </li>
        ))}
        {failed.map((r) => (
          <li key={r.item.wo.id} className="flex items-start gap-2" title={r.code ?? undefined}>
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <WoLabel wo={r.item.wo} />
            <span className="text-destructive">— {r.error}</span>
          </li>
        ))}
        {blocked.map((b) => (
          <li key={b.wo.id} className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <WoLabel wo={b.wo} />
            <span>— {b.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReasonField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <div className="space-y-1.5 border-t pt-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium">Gerekçe (tüm iş emirlerine yazılır)</span>
        {CANCEL_REASON_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={disabled}
            onClick={() => onChange(p)}
            className="rounded border px-1.5 py-0.5 text-[11px] hover:bg-muted"
          >
            {p}
          </button>
        ))}
      </div>
      <Textarea
        rows={2}
        aria-label="Gerekçe"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        maxLength={500}
        placeholder="En az 3 karakter"
        className="text-xs"
      />
    </div>
  );
}

function PlanBody({ bulk }: { bulk: ReturnType<typeof useWoBulkCancel> }) {
  const { results, plan, planQuery } = bulk;
  if (results) return <ResultList results={results} blocked={plan?.blocked ?? []} />;
  if (planQuery.isLoading) {
    return (
      <div className="space-y-2 py-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (planQuery.isError || !plan) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
        Önizleme alınamadı.
      </div>
    );
  }
  return <PlanList planned={plan.planned} blocked={plan.blocked} />;
}

/**
 * TOPLU İŞ EMRİ İPTALİ. İptal edilecek ve edilemeyecek HER iş emri listelenir;
 * gerekçe bir kez sorulur. Toplar varsayılan kararla (ham stok) çözülür; fason
 * kararı gereken iş emri tek başına iptal edilir.
 */
export function WorkOrderBulkCancelDialog({ open, onOpenChange, workOrders, onDone }: Props) {
  const [reason, setReason] = useState("");
  const bulk = useWoBulkCancel(open, workOrders, onDone);
  const { running, results } = bulk;
  const plannedCount = bulk.plan?.planned.length ?? 0;
  const reasonOk = reason.trim().length >= MIN_REASON_LENGTH;

  useEffect(() => {
    if (open) {
      setReason("");
      bulk.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız açılışta / hedef değişince sıfırla
  }, [open, bulk.ids]);

  // Koşu sürerken kapatılamaz — yarıda kalan döngü özetsiz kalırdı.
  const handleOpenChange = (next: boolean) => !running && onOpenChange(next);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Seçili {workOrders.length} iş emrini iptal et
          </DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            Bu işlem geri alınamaz.
            <InfoHint text="Toplar varsayılan kararla (ham stok) çözülür. Top başına farklı karar (fire, hatalı kayıt) ya da fason kararı için iş emrini tek başına iptal edin." />
          </DialogDescription>
        </DialogHeader>
        <PlanBody bulk={bulk} />
        {!results && <ReasonField value={reason} onChange={setReason} disabled={running} />}
        <DialogFooter>
          {results ? (
            <Button type="button" onClick={() => onOpenChange(false)}>
              Kapat
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={running}>
                Vazgeç
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void bulk.run(reason.trim())}
                disabled={running || plannedCount === 0 || !reasonOk}
              >
                {running && <Loader2 className="h-4 w-4 animate-spin" />}
                {running ? `İptal ediliyor (${bulk.progress}/${plannedCount})` : `${plannedCount} iş emrini iptal et`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
