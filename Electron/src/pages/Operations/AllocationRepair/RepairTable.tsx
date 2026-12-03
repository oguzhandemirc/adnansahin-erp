import { AlertTriangle, CheckCircle2, Loader2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { RepairableShipment } from "./service";

const LINK_CLS = "cursor-pointer underline decoration-dotted underline-offset-4 hover:text-primary";

/** Üstteki özet şeridi — "ne kadar mal defterde yok" tek bakışta. */
export function RepairSummary({
  shipmentCount,
  gap,
  repairableCount,
  gain,
}: {
  shipmentCount: number;
  gap: number;
  repairableCount: number;
  gain: number;
}) {
  if (shipmentCount === 0) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
        <CheckCircle2 className="h-5 w-5" />
        <span>Siparişe yazılamayan sevkiyat yok — defter temiz.</span>
      </div>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950/40">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <AlertTriangle className="h-4 w-4" /> Deftere işlenmemiş
        </div>
        <div className="mt-1 text-2xl font-semibold">{Math.round(gap).toLocaleString("tr-TR")} m</div>
        <div className="text-xs text-muted-foreground">{shipmentCount} sevkiyatta</div>
      </div>
      <div className="rounded-md border bg-muted/40 px-4 py-3">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <Wrench className="h-4 w-4" /> Bugün onarılabilir
        </div>
        <div className="mt-1 text-2xl font-semibold">{Math.round(gain).toLocaleString("tr-TR")} m</div>
        <div className="text-xs text-muted-foreground">{repairableCount} sevkiyatta</div>
      </div>
    </div>
  );
}

/**
 * Sipariş numaraları — id GELDİYSE tıklanabilir, gelmediyse düz metin.
 *
 * TEK SATIR: ilk numara + "+N"; "+N" tüm listeyi açar (id varsa her biri tıklanabilir),
 * `title` tam listeyi taşır. Alt alta dizilen 30+ numara satırı ekrandan uzun yapıyor,
 * sarmada satır başına yetim virgül düşüyordu (görsel tur 2026-12-03).
 *
 * ⚠️ Eski sunucu `orders` alanını göndermez; o zaman numara okunur ama açılmaz.
 * Numaradan id'yi arayarak "yine de tıklanabilir yapmak" mükerrer numarada
 * YANLIŞ siparişi açardı — sessiz yanlış, görünür eksikten kötüdür.
 */
function OrderNumberLinks({
  row,
  onOrder,
}: {
  row: RepairableShipment;
  onOrder: (orderId: string) => void;
}) {
  const linked = row.orders?.length ? row.orders : null;
  const numbers = linked ? linked.map((o) => o.orderNumber) : row.orderNumbers;
  if (numbers.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  const full = numbers.join(", ");
  const extra = numbers.length - 1;
  const link = (o: { id: string; orderNumber: string }) => (
    <button type="button" className={LINK_CLS} onClick={() => onOrder(o.id)} title="Sipariş detayını aç">
      {o.orderNumber}
    </button>
  );
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs" title={full}>
      {linked ? link(linked[0]!) : <span className="text-muted-foreground">{numbers[0]}</span>}
      {extra > 0 &&
        (linked ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Tüm siparişler (${numbers.length})`}
                className="rounded border border-amber-500/40 bg-amber-500/10 px-1 font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
              >
                +{extra}
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-h-72 w-auto max-w-md overflow-auto p-2 text-xs">
              <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
                {linked.map((o) => (
                  <li key={o.id}>{link(o)}</li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        ) : (
          <span className="text-muted-foreground">+{extra}</span>
        ))}
    </span>
  );
}

/** Tek satır — tablo gövdesinden ayrı: numaralar tıklanabilir olunca uzadı. */
function RepairShipmentRow({
  s,
  onSelect,
  onOrder,
  onShipment,
  busyId,
}: {
  s: RepairableShipment;
  onSelect: (s: RepairableShipment) => void;
  onOrder: (orderId: string) => void;
  onShipment: (shipmentId: string) => void;
  busyId?: string;
}) {
  const repairable = s.onarilabilirMetraj > 0.001;
  return (
    <tr className="border-t [&>td]:px-3 [&>td]:py-2 [&>td]:align-top">
      <td className="font-medium">
        <button
          type="button"
          className={LINK_CLS}
          onClick={() => onShipment(s.shipmentId)}
          title="Sevkiyat detayını aç"
        >
          {s.shipmentNo}
        </button>
        <div className="text-xs text-muted-foreground">
          {s.dispatchedAt ? new Date(s.dispatchedAt).toLocaleDateString("tr-TR") : "—"}
        </div>
      </td>
      <td>{s.customer?.name ?? "—"}</td>
      <td>
        <OrderNumberLinks row={s} onOrder={onOrder} />
      </td>
      <td className="text-right">{Math.round(s.icerikMetraj)}</td>
      <td className="text-right">{Math.round(s.yazilanMetraj)}</td>
      <td className="text-right font-semibold text-amber-700 dark:text-amber-400">
        {Math.round(s.bosluk)}
      </td>
      <td className="text-right font-semibold">
        {repairable ? (
          <span className="text-emerald-700 dark:text-emerald-400">
            {Math.round(s.onarilabilirMetraj)}
          </span>
        ) : (
          <span className="text-muted-foreground">0</span>
        )}
      </td>
      <td className="text-right">
        <Button
          size="sm"
          variant={repairable ? "default" : "outline"}
          disabled={!repairable || busyId === s.shipmentId}
          onClick={() => onSelect(s)}
          title={
            repairable
              ? "Ne yazılacağını göster"
              : "Bugün de yazılamıyor — sipariş dolu ya da kumaş/renk/en tutmuyor"
          }
          className="gap-1.5"
        >
          {busyId === s.shipmentId && <Loader2 className="h-4 w-4 animate-spin" />}
          İncele
        </Button>
      </td>
    </tr>
  );
}

/** Sevkiyat listesi — onarılabilir olanlar üstte. */
export function RepairShipmentTable({
  rows,
  onSelect,
  onOrder,
  onShipment,
  busyId,
}: {
  rows: RepairableShipment[];
  onSelect: (s: RepairableShipment) => void;
  onOrder: (orderId: string) => void;
  onShipment: (shipmentId: string) => void;
  busyId?: string;
}) {
  const sorted = [...rows].sort((a, b) => b.onarilabilirMetraj - a.onarilabilirMetraj);
  if (sorted.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
            <th>Sevkiyat</th>
            <th>Müşteri</th>
            <th>Sipariş</th>
            <th className="text-right">Çıkan</th>
            <th className="text-right">Yazılan</th>
            <th className="text-right">Eksik</th>
            <th className="text-right">Onarılabilir</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => (
            <RepairShipmentRow
              key={s.shipmentId}
              s={s}
              onSelect={onSelect}
              onOrder={onOrder}
              onShipment={onShipment}
              busyId={busyId}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
