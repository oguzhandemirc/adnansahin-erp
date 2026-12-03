import type { MouseEvent } from "react";
import { List } from "lucide-react";
import { formatNumber, safeFormat } from "@/lib/format";
import { cn } from "@/lib/utils";
import { InfoHint } from "@/components/ui/info-hint";
import { DeadlineBadge } from "@/components/operations/DeadlineBadge";
import { KunyeBand as Band, KunyeRow as Row } from "@/components/operations/KunyeTable";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import { workOrderTypeLabels } from "@/types/enums";
import { orderQtyText } from "@/pages/Operations/Orders/order-cell-text";
import { summarizeLinkedFulfillment } from "../order-fulfillment";
import type { WorkOrder } from "../types";
import { OUTPUT_ROLLS_ANCHOR } from "./output-rolls";
import { closedHeadlines, headlineScopeLabel, liveHeadline } from "./produced-headline";
import { sheetCustomers, sheetFasonLines, sheetOrders, sheetStartedAt } from "./sheet-kunye";

const MT = "MT";
const DT = "dd.MM.yyyy";
const DTT = "dd.MM.yyyy HH:mm";

/**
 * İş emri yan paneli künyesi (2026-12-03 sadeleştirme) — sipariş paneliyle AYNI kalıp:
 * iki sütun, sabit sıra, üç bant: kimlik → miktar → durum/tarih. Her bilgi BİR kez;
 * sayı biçimi `orderQtyText` (sipariş paneliyle tek kaynak).
 */
export function SheetKunye({ wo, onBeforeOpen }: { wo: WorkOrder; onBeforeOpen?: () => void }) {
  const openTarget = useOpenTarget();
  const customers = sheetCustomers(wo);
  const orders = sheetOrders(wo);
  const hasOrders = orders.length > 0;
  const fulfill = summarizeLinkedFulfillment(wo.orderLinks ?? []);
  const fason = sheetFasonLines(wo);
  const startedAt = sheetStartedAt(wo);
  const open = wo.status === "PLANNED" || wo.status === "IN_PROGRESS";
  const batches = wo.batches ?? [];
  const props = wo.targetProperties ?? [];
  const input = wo.inputRolls;
  const remaining = wo.allocation && wo.allocation.allocated > 0 ? wo.allocation.remaining : null;

  return (
    <div className="overflow-hidden rounded-lg border bg-background" data-testid="wo-kunye">
      {/* ── Kimlik ── */}
      <Band first>
        <Row label="Müşteri" testId="kunye-musteri">
          <span className="font-semibold">
            {customers.length > 0 ? customers.join(", ") : wo.type === "STOCK_PRODUCTION" ? "Stoğa üretim" : "—"}
          </span>
        </Row>
        {hasOrders && (
          <Row label={orders.length > 1 ? "Siparişler" : "Sipariş"} testId="kunye-siparis-no">
            <span className="flex flex-wrap gap-x-3">
              {orders.map((o, i) => (
                <button
                  key={o.id ?? `${o.orderNumber}-${i}`}
                  type="button"
                  title="Siparişi aç"
                  className="whitespace-nowrap font-mono text-primary underline underline-offset-2"
                  onClick={(e) => {
                    onBeforeOpen?.();
                    openTarget(`/operations/orders?focus=${o.id}`, e);
                  }}
                >
                  {o.orderNumber}
                </button>
              ))}
            </span>
          </Row>
        )}
        {batches.length > 0 && (
          <Row label="Parti" testId="kunye-parti">
            <span className="whitespace-nowrap font-mono">{batches.map((b) => b.batchNumber).join(", ")}</span>
          </Row>
        )}
        <Row label="Kumaş" testId="kunye-kumas">
          <span className="font-medium">{wo.targetItem?.name ?? "—"}</span>
        </Row>
        <Row label="Renk">
          {wo.targetColor ? (
            <span className="inline-flex items-center gap-1.5">
              {wo.targetColor.hex && (
                <span className="h-3 w-3 rounded-full border" style={{ backgroundColor: wo.targetColor.hex }} />
              )}
              {wo.targetColor.name}
            </span>
          ) : (
            "Ham / renksiz"
          )}
        </Row>
        <Row label="En" testId="kunye-en">
          {wo.width != null ? `${wo.width} cm` : "—"}
        </Row>
        {wo.foldType && <Row label="Kat tipi">{wo.foldType}</Row>}
        {props.length > 0 && (
          <Row label="Özellikler">
            <span className="flex flex-wrap gap-1">
              {props.map((p, i) => (
                <span key={p.propertyId ?? p.property?.id ?? `${p.property?.name}-${i}`} className="rounded border px-1.5 text-xs">
                  {p.property.name}
                </span>
              ))}
            </span>
          </Row>
        )}
        <Row label="Tip · rota">
          {workOrderTypeLabels[wo.type]} · {wo.routeTemplate?.name ?? "Özel rota"}
        </Row>
      </Band>

      {/* ── Miktar ── */}
      <Band>
        {hasOrders && (
          <Row
            label={
              <span className="inline-flex items-center gap-1">
                Sipariş miktarı
                {fulfill.unmeasured > 0 && <InfoHint text={`${fulfill.unmeasured} kalem metre dışı (kg/adet) — toplama girmez.`} />}
              </span>
            }
            testId="kunye-siparis"
          >
            <span className="tabular-nums">{orderQtyText(fulfill.requested, MT)}</span>
          </Row>
        )}
        <Row label="Üretime giren" testId="kunye-giren">
          <span className="tabular-nums">
            {input && input.count > 0 ? `${input.count} top · ${orderQtyText(input.totalMeters, MT)}` : "—"}
          </span>
        </Row>
        <Row label="Üretilen" testId="kunye-uretilen">
          <Produced wo={wo} onOpenList={(e) => {
            onBeforeOpen?.();
            openTarget(`/operations/work-orders/${wo.id}`, e, { focusSection: OUTPUT_ROLLS_ANCHOR });
          }} />
        </Row>
        {hasOrders && (
          <>
            <Row label="Sevk" testId="kunye-sevk">
              <span className="tabular-nums">{orderQtyText(fulfill.shipped, MT)}</span>
            </Row>
            <Row label="Açık" testId="kunye-acik">
              <span className={cn("tabular-nums font-semibold", fulfill.open > 0 && "text-destructive")}>
                {orderQtyText(fulfill.open, MT)}
              </span>
            </Row>
          </>
        )}
        {remaining != null && remaining !== 0 && (
          <Row label="Paylaştırılmamış" testId="kunye-paylastirma">
            <span className={cn("tabular-nums font-medium", remaining < 0 ? "text-destructive" : "text-warning")}>
              {remaining < 0 ? `${orderQtyText(-remaining, MT)} fazla` : orderQtyText(remaining, MT)}
            </span>
          </Row>
        )}
      </Band>

      {/* ── Durum ve tarih ── */}
      <Band>
        {fason.length > 0 && (
          <Row label="Fasonda" testId="kunye-fason">
            {fason.map((f, i) => (
              <div key={f.stepId ?? `${f.firm}-${i}`}>
                <span className="font-medium">{f.firm}</span>
                {f.days != null && <span className="text-muted-foreground"> · {f.days} gündür</span>}
              </div>
            ))}
          </Row>
        )}
        <Row label="Oluşturma">
          <span className="tabular-nums">{safeFormat(wo.createdAt, DTT)}</span>
        </Row>
        {startedAt && (
          <Row label="Başlama" testId="kunye-baslama">
            <span className="tabular-nums">{safeFormat(startedAt, DTT)}</span>
          </Row>
        )}
        {wo.plannedEndDate && (
          <Row label="Termin" testId="kunye-termin">
            {open ? (
              <DeadlineBadge deadline={wo.plannedEndDate} className="[&>span:first-child]:text-sm" />
            ) : (
              <span className="tabular-nums">{safeFormat(wo.plannedEndDate, DT)}</span>
            )}
          </Row>
        )}
        {wo.status === "COMPLETED" && wo.closeSnapshot && (
          <Row label="Kapanış" testId="kunye-kapanis">
            <span className="tabular-nums">{safeFormat(wo.closeSnapshot.closedAt, DTT)}</span>
          </Row>
        )}
        {wo.status === "CANCELLED" && wo.cancelledAt && (
          <Row label="İptal" testId="kunye-iptal">
            <span className="tabular-nums">{safeFormat(wo.cancelledAt, DTT)}</span>
            {wo.cancelReason && <div className="text-xs text-muted-foreground">Sebep: {wo.cancelReason}</div>}
          </Row>
        )}
      </Band>
    </div>
  );
}

/** Üretilen tek satır: top · metre · kalite kapsamı · A1/Fire · verim + listeyi aç. */
function Produced({ wo, onOpenList }: { wo: WorkOrder; onOpenList: (e: MouseEvent) => void }) {
  const p = wo.producedRolls;
  const snap = wo.closeSnapshot;
  const head = snap ? closedHeadlines(snap, p).snap : liveHeadline(p);
  const scope = snap ? closedHeadlines(snap, p).scope : headlineScopeLabel(p?.headline);
  const a1 = snap ? snap.lines.filter((l) => l.bucket === "A1").length : (p?.a1.count ?? 0);
  const fire = snap ? snap.lines.filter((l) => l.bucket === "SCRAP").length : (p?.fire.count ?? 0);
  if (head.count === 0 && a1 === 0 && fire === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="tabular-nums font-medium">
        {head.count} top · {orderQtyText(head.meters, MT)}
      </span>
      {scope && <span className="text-xs text-muted-foreground">{scope}</span>}
      {a1 > 0 && <span className="text-xs tabular-nums">A1 {a1}</span>}
      {fire > 0 && <span className="text-xs tabular-nums text-destructive">Fire {fire}</span>}
      {snap?.yieldPct != null && (
        <span className="text-xs tabular-nums text-muted-foreground">Verim %{formatNumber(snap.yieldPct, 1)}</span>
      )}
      <button
        type="button"
        className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2"
        title="Sol tık: bu sekmede · Shift/Ctrl+tık: yeni sekmede"
        onClick={onOpenList}
      >
        <List className="h-3 w-3" /> Listeyi aç
      </button>
    </span>
  );
}

