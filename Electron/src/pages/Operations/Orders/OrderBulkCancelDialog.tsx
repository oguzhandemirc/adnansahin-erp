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
import { reasonPresetService } from "@/pages/ReasonPresets/service";
import { orderService, type OrderCancelAction } from "./service";
import type { Order } from "./types";
import {
  buildOrderCancelReason,
  bulkCancelSummary,
  loadPlan,
  runSequential,
  type Blocked,
  type BulkCancelResult,
  type Planned,
} from "./bulk-cancel";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** İptal hedefi — seçimdeki sırayla. */
  orders: Order[];
  /** Toplu iptal koşusu bittiğinde (başarılı/başarısız fark etmez) — seçim temizlenir. */
  onDone?: () => void;
}

const ACTION_SHORT: Record<OrderCancelAction, string> = {
  UNLINK_ONLY: "bağı koparılır",
  CONVERT_TO_STOCK: "stoğa çevrilir",
  CANCEL_WO: "iş emri iptal edilir",
};

/** Sebep kataloğu + seçim — toplu akışta BİR KEZ sorulur, tüm siparişlere yazılır. */
function useCancelReason(open: boolean) {
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const presets = useQuery({
    queryKey: ["reason-presets", "order-cancel"],
    queryFn: () => reasonPresetService.list(false),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const options = useMemo(
    () => (presets.data ?? []).filter((p) => p.kind === "ORDER_CANCEL").sort((a, b) => a.sortOrder - b.sortOrder),
    [presets.data],
  );
  const chosen = options.find((p) => p.code === code);
  const needsText = chosen?.requiresText === true;
  return {
    code,
    text,
    options,
    needsText,
    incomplete: needsText && text.trim().length === 0,
    body: () => buildOrderCancelReason(chosen, text),
    choose: (c: string) => {
      setCode(c);
      setText("");
    },
    setText,
    reset: () => {
      setCode("");
      setText("");
    },
  };
}

/**
 * Önizleme + sıralı koşu. Backend'de toplu uç YOK: tekil `POST /orders/:id/cancel`
 * SIRAYLA çağrılır, hata diğerlerini durdurmaz, sonunda özet gösterilir.
 */
function useBulkCancel(open: boolean, orders: Order[], onDone?: () => void) {
  const qc = useQueryClient();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<BulkCancelResult<Planned>[] | null>(null);
  const ids = useMemo(() => orders.map((o) => o.id), [orders]);
  const planQuery = useQuery({
    queryKey: ["order-bulk-cancel-preview", ids],
    queryFn: () => loadPlan(orders),
    // Koşu başlayınca/sonuç ekranında plan DONAR: pencere odağıyla yeniden çekilen plan
    // az önce iptal edilenleri "iptal edilemedi" kovasına atıyordu (inceleme 2026-12-03).
    enabled: open && orders.length > 0 && !running && results == null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 0,
    gcTime: 0,
  });
  const plan = planQuery.data;

  const run = async (reason: ReturnType<typeof buildOrderCancelReason>) => {
    if (!plan || plan.planned.length === 0) return;
    setRunning(true);
    setProgress(0);
    const out = await runSequential(
      plan.planned,
      (p) =>
        orderService.cancelWithActions(
          p.order.id,
          // Kullanıcının listede gördüğü işlem gönderilir (önizlemenin varsayılanı).
          p.workOrders.map((wo) => ({ workOrderId: wo.id, action: wo.defaultAction })),
          reason,
          { quiet: true },
        ),
      setProgress,
    );
    setRunning(false);
    setResults(out);
    const ok = out.filter((r) => r.ok).length;
    const failed = out.length - ok + plan.blocked.length;
    if (failed === 0) toast.success(bulkCancelSummary(ok, failed));
    else toast.warning(bulkCancelSummary(ok, failed));
    void qc.invalidateQueries({ queryKey: ["orders"] });
    void qc.invalidateQueries({ queryKey: ["work-orders"] });
    onDone?.();
  };
  const reset = () => {
    setResults(null);
    setProgress(0);
  };
  return { ids, planQuery, plan, running, progress, results, run, reset };
}

function OrderLabel({ order }: { order: Order }) {
  return (
    <>
      <span className="font-mono font-semibold">{order.orderNumber}</span>{" "}
      <span className="text-muted-foreground">{order.customer?.name ?? "—"}</span>
    </>
  );
}

function PlanList({ planned, blocked }: { planned: Planned[]; blocked: Blocked[] }) {
  return (
    <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1 text-sm">
      <section data-testid="bulk-cancel-planned">
        <div className="mb-1 font-medium">İptal edilecek ({planned.length})</div>
        {planned.length === 0 && <div className="text-muted-foreground">İptal edilebilecek sipariş yok.</div>}
        <ul className="space-y-1">
          {planned.map((p) => (
            <li key={p.order.id} className="rounded border px-2 py-1">
              <OrderLabel order={p.order} />
              {p.workOrders.length > 0 && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {p.workOrders.map((wo) => `${wo.workOrderNumber}: ${ACTION_SHORT[wo.defaultAction]}`).join(" · ")}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {blocked.length > 0 && (
        <section data-testid="bulk-cancel-blocked">
          <div className="mb-1 font-medium text-destructive">İptal edilemeyecek ({blocked.length})</div>
          <ul className="space-y-1">
            {blocked.map((b) => (
              <li key={b.order.id} className="rounded border border-destructive/30 bg-destructive/5 px-2 py-1">
                <OrderLabel order={b.order} />
                <div className="text-xs">{b.reason}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ResultList({ results, blocked }: { results: BulkCancelResult<Planned>[]; blocked: Blocked[] }) {
  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  return (
    <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1 text-sm" data-testid="bulk-cancel-result">
      <div className="font-medium">{bulkCancelSummary(ok.length, failed.length + blocked.length)}</div>
      <ul className="space-y-1">
        {ok.map((r) => (
          <li key={r.item.order.id} className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <OrderLabel order={r.item.order} />
          </li>
        ))}
        {failed.map((r) => (
          <li key={r.item.order.id} className="flex items-start gap-2" title={r.code ?? undefined}>
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <OrderLabel order={r.item.order} />
            <span className="text-destructive">— {r.error}</span>
          </li>
        ))}
        {blocked.map((b) => (
          <li key={b.order.id} className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <OrderLabel order={b.order} />
            <span>— {b.reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReasonField({ reason, disabled }: { reason: ReturnType<typeof useCancelReason>; disabled: boolean }) {
  return (
    <div className="grid gap-1 border-t pt-3">
      <label htmlFor="bulk-cancel-reason" className="text-xs text-muted-foreground">
        İptal sebebi (isteğe bağlı, tüm siparişlere yazılır)
      </label>
      <select
        id="bulk-cancel-reason"
        className="h-8 rounded-md border bg-background px-2 text-sm"
        value={reason.code}
        disabled={disabled}
        onChange={(e) => reason.choose(e.target.value)}
      >
        <option value="">— Seçilmedi</option>
        {reason.options.map((p) => (
          <option key={p.code} value={p.code}>
            {p.label}
          </option>
        ))}
      </select>
      {reason.needsText && (
        <input
          autoFocus
          className="h-8 rounded-md border bg-background px-2 text-sm"
          placeholder="Sebebi yazın"
          value={reason.text}
          disabled={disabled}
          onChange={(e) => reason.setText(e.target.value)}
        />
      )}
    </div>
  );
}

function PlanBody({ bulk }: { bulk: ReturnType<typeof useBulkCancel> }) {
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
 * TOPLU SİPARİŞ İPTALİ. İptal edilecek ve edilemeyecek HER sipariş (no, müşteri)
 * listelenir. Bağlı iş emirleri önizlemenin varsayılan işlemiyle uygulanır
 * (listede yazar); farklı işlem isteyen siparişi tek başına iptal eder.
 */
export function OrderBulkCancelDialog({ open, onOpenChange, orders, onDone }: Props) {
  const reason = useCancelReason(open);
  const bulk = useBulkCancel(open, orders, onDone);
  const { running, results } = bulk;
  const plannedCount = bulk.plan?.planned.length ?? 0;

  useEffect(() => {
    if (open) {
      reason.reset();
      bulk.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız açılışta / hedef değişince sıfırla
  }, [open, bulk.ids]);

  // Koşu sürerken kapatılamaz — yarıda kalan döngü özetsiz kalırdı.
  const handleOpenChange = (next: boolean) => !running && onOpenChange(next);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Seçili {orders.length} siparişi iptal et
          </DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            Bu işlem geri alınamaz.
            <InfoHint text="Bağlı iş emirleri yazan işlemle uygulanır; farklı işlem seçmek için siparişi tek başına iptal edin." />
          </DialogDescription>
        </DialogHeader>
        <PlanBody bulk={bulk} />
        {!results && <ReasonField reason={reason} disabled={running} />}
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
                onClick={() => void bulk.run(reason.body())}
                disabled={running || plannedCount === 0 || reason.incomplete}
              >
                {running && <Loader2 className="h-4 w-4 animate-spin" />}
                {running ? `İptal ediliyor (${bulk.progress}/${plannedCount})` : `${plannedCount} siparişi iptal et`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
