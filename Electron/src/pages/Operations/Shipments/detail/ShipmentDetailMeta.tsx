import { useState, type ReactNode } from "react";
import { ClipboardList, Undo2 } from "lucide-react";
import { LinkOrdersAction } from "./LinkOrdersDialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { safeFormat, formatNumber } from "@/lib/format";
import { shipmentDestinationLabels, type ShipmentDetail } from "../types";
import { OrdersModal } from "./OrdersModal";
import { ReturnsModal } from "./ReturnsModal";
import { DispatchNoteEditor } from "../DispatchNoteEditor";
import { ManualSackCountEditor } from "../ManualSackCountEditor";
import { PROCEDURE_CODE_BOS, procedureCodeView } from "@/pages/Operations/SackStore/procedureCode";

const num = (v: number | null | undefined) => formatNumber(v, 1);
const int = (v: number | null | undefined) => formatNumber(v, 0);
/** Sipariş şeridinde adıyla gösterilen en çok sipariş; kalanı "+n" ile modala. */
const ORDER_PREVIEW = 3;

/**
 * Sevkiyat detayının üst özeti — TEK kompakt kart, yukarıdan aşağı patronun sorusu:
 *  1. satır: KİME (müşteri · şube) · NE ZAMAN (sevk tarihi) · NE KADAR (top · m · çuval · kg · iade)
 *  2. satır: HANGİ SİPARİŞE (sipariş numaraları + Siparişler/Siparişe bağla/İadeler) · araç · hedef
 *  3. satır: irsaliye açıklaması + araca yüklenen çuval adedi (tek satırlık düzenleyiciler)
 * İrsaliye numarası sayfa başlığındaki sevkiyat numarasıdır (belge numarası aynıdır).
 * Rakamlar BRÜT (`summary`, iade dahil); süzülmüş kümenin toplamı listenin altındadır.
 */
export function ShipmentDetailMeta({ d }: { d: ShipmentDetail }) {
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [returnsOpen, setReturnsOpen] = useState(false);

  return (
    <div className="shrink-0 pb-3">
      <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
        <KpiRow d={d} />
        <OrdersRow d={d} onOrders={() => setOrdersOpen(true)} onReturns={() => setReturnsOpen(true)} />
        {/* 3 — irsaliye açıklaması (annotation, her an düzenlenir) + araca yüklenen çuval
            adedi (bayrak kapalıysa hiç çizilmez). İkisi tek satırda. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t px-4 py-1.5">
          <div className="flex min-w-[16rem] max-w-3xl flex-1">
            <DispatchNoteEditor shipmentId={d.id} compact />
          </div>
          <ManualSackCountEditor
            shipmentId={d.id}
            systemCount={d.summary?.sackCount ?? 0}
            value={d.manualSackCount ?? null}
            compact
          />
        </div>
      </div>

      <OrdersModal d={d} open={ordersOpen} onOpenChange={setOrdersOpen} />
      <ReturnsModal d={d} open={returnsOpen} onOpenChange={setReturnsOpen} />
    </div>
  );
}

/** 1 — kime · ne zaman · ne kadar (brüt). */
function KpiRow({ d }: { d: ShipmentDetail }) {
  const hasReturns = d.summary.returnedCount > 0;
  return (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-2 px-4 py-2.5">
      <Metric label="Müşteri" className="min-w-0 max-w-[28rem]">
        <span className="block truncate" title={d.customer.name}>
          {d.customer.name}
          {d.branch && (
            <span className="text-sm font-normal text-muted-foreground">
              {" · "}
              {d.branch.name}
              {d.branch.code ? ` (${d.branch.code})` : ""}
            </span>
          )}
        </span>
      </Metric>
      <Sep />
      <Metric label="Sevk tarihi">
        {d.dispatchedAt ? (
          safeFormat(d.dispatchedAt, "dd.MM.yyyy HH:mm")
        ) : (
          <span className="text-muted-foreground">Sevk edilmedi</span>
        )}
      </Metric>
      <Sep />
      <Metric label="Top">{int(d.summary.rollCount)}</Metric>
      <Metric label="Metre" strong>
        {num(d.summary.totalMeters)} <Unit>m</Unit>
      </Metric>
      <Metric label="Çuval">{int(d.summary.sackCount)}</Metric>
      <Metric label="Kg">
        {num(d.summary.totalKg)} <Unit>kg</Unit>
      </Metric>
      <Metric label="İade" tone={hasReturns ? "warn" : "muted"}>
        {hasReturns ? (
          <>
            {int(d.summary.returnedCount)} <Unit>top</Unit> · {num(d.summary.returnedMeters)} <Unit>m</Unit>
          </>
        ) : (
          "Yok"
        )}
      </Metric>
    </div>
  );
}

/** 2 — hangi siparişe (numaralar + Siparişler / Siparişe bağla / İadeler) · araç · hedef. */
function OrdersRow({
  d,
  onOrders,
  onReturns,
}: {
  d: ShipmentDetail;
  onOrders: () => void;
  onReturns: () => void;
}) {
  const proc = procedureCodeView(d);
  const vehicle = [d.plateNumber, d.driverName, d.carrier].filter(Boolean).join(" · ");
  const shownOrders = d.orders.slice(0, ORDER_PREVIEW);
  const moreOrders = d.orders.length - shownOrders.length;
  const btn = "h-7 gap-1.5 px-2 text-xs";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t bg-muted/30 px-4 py-1.5 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground">Sipariş</span>
        {d.orders.length === 0 && <span className="font-medium">bağlı değil</span>}
        {shownOrders.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={onOrders}
            className="rounded border bg-background px-1.5 py-0.5 font-mono text-xs font-medium hover:border-primary/50 hover:text-primary"
            title="Bu sevkiyatın sipariş satırlarını göster"
          >
            {o.orderNumber}
          </button>
        ))}
        {moreOrders > 0 && <span className="text-muted-foreground">+{moreOrders}</span>}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={btn}
          disabled={d.orders.length === 0}
          onClick={onOrders}
        >
          <ClipboardList className="h-3.5 w-3.5" /> Siparişler ({d.orders.length})
        </Button>
        <LinkOrdersAction d={d} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={btn}
          disabled={d.summary.returnedCount === 0}
          onClick={onReturns}
        >
          <Undo2 className="h-3.5 w-3.5" /> İadeler ({d.summary.returnedCount})
        </Button>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
        <Info label="Araç" value={vehicle} />
        <Info label="Hedef" value={shipmentDestinationLabels[d.destination]} />
        {proc.goster && <Info label="Gümrük/İhracat No" value={proc.deger ?? PROCEDURE_CODE_BOS} />}
      </div>
    </div>
  );
}

/** Özet hücresi — etiket üstte küçük/mat, değer altta kalın; `strong` ana rakam. */
function Metric({
  label,
  children,
  strong,
  tone,
  className,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
  tone?: "warn" | "muted";
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-lg font-semibold leading-tight tabular-nums",
          strong && "font-bold text-primary",
          tone === "warn" && "text-warning",
          tone === "muted" && "font-normal text-muted-foreground",
        )}
      >
        {children}
      </span>
    </div>
  );
}

function Unit({ children }: { children: ReactNode }) {
  return <span className="text-xs font-normal text-muted-foreground">{children}</span>;
}

/** Bağlam blokları arası dikey ince ayraç (dar ekranda gizlenir, sarma bozulmasın). */
function Sep() {
  return <span className="hidden h-8 w-px shrink-0 self-center bg-border lg:block" aria-hidden />;
}

function Info({ label, value }: { label: string; value: string | null }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value || "—"}</span>
    </span>
  );
}
