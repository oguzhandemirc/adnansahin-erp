import { formatNumber, safeFormat } from "@/lib/format";
import { StatusBadge } from "@/components/operations/StatusBadge";
import { dayText, lineLabelsText, orderMetreText, orderSevkText, orderSevkTone } from "@/pages/Operations/Orders/order-cell-text";
import type { Order } from "@/pages/Operations/Orders/types";
import type { OpenOrder, OpenOrderLine } from "@/pages/Operations/SackContentEdit/types";
import type { ShipmentListItem } from "@/pages/Operations/Shipments/types";
import type { ReturnRow } from "@/pages/Operations/Returns/service";
import type { CustomerOrderProfileRow } from "@/pages/Reports/Customer/service";
import { SummaryTable, type Column, type RowOpen } from "./SummarySection";
import { SUMMARY_LIMIT } from "./customerSummaryService";

const num = (n: number | string | null | undefined, d = 1) => formatNumber(n, d);
const day = (iso: string | null | undefined) => safeFormat(iso, "dd.MM.yyyy");
/** Uzun metin tek satırda kalsın; tamamı fare üstünde. Geniş bölümde (`@4xl`, büyük özet penceresi) sınır açılır. */
const Clip = ({ text, w = "max-w-[180px] @4xl:max-w-[360px]" }: { text: string; w?: string }) => (
  <span className={`block truncate ${w}`} title={text}>
    {text || "—"}
  </span>
);

const ORDER_COLS: Column<Order>[] = [
  { header: "Sipariş no", cell: (o) => <span className="font-mono">{o.orderNumber}</span> },
  { header: "Tarih", cell: (o) => dayText(o.orderDate) || "—" },
  { header: "Şube", cell: (o) => <Clip text={o.branch?.name ?? ""} w="max-w-[120px] @4xl:max-w-[220px]" /> },
  { header: "Kumaş", cell: (o) => <Clip text={lineLabelsText(o.lines, "item")} />, className: "w-full" },
  { header: "Metre", cell: (o) => orderMetreText(o), align: "right" },
  {
    header: "Sevk",
    cell: (o) => (
      <StatusBadge status={o.status} labels={{ [o.status]: orderSevkText(o) }} tones={{ [o.status]: orderSevkTone(o) }} className="px-1.5 py-0 text-xs" />
    ),
  },
];

export function RecentOrdersTable({ rows, onOpen }: { rows: Order[]; onOpen?: RowOpen<Order> }) {
  return <SummaryTable rows={rows} columns={ORDER_COLS} rowKey={(o) => o.id} onRowClick={onOpen} />;
}

export type OpenLineRow = { order: OpenOrder["order"]; line: OpenOrderLine };

const OPEN_COLS: Column<OpenLineRow>[] = [
  { header: "Sipariş no", cell: (r) => <span className="font-mono">{r.order.orderNumber}</span> },
  { header: "Şube", cell: (r) => <Clip text={r.order.branch?.name ?? ""} w="max-w-[120px] @4xl:max-w-[220px]" /> },
  { header: "Kumaş", cell: (r) => <Clip text={r.line.customerItemName ?? r.line.item.name} />, className: "w-full" },
  { header: "Renk", cell: (r) => <Clip text={r.line.customerColorName ?? r.line.color?.name ?? ""} w="max-w-[120px] @4xl:max-w-[220px]" /> },
  { header: "En", cell: (r) => (r.line.width == null ? "—" : num(r.line.width, 0)), align: "right" },
  { header: "İstenen", cell: (r) => num(r.line.requested), align: "right" },
  { header: "Sevk", cell: (r) => num(r.line.shipped), align: "right" },
  { header: "Açık", cell: (r) => <span className="font-medium">{num(r.line.openQty)}</span>, align: "right" },
];

/** En çok bu kadar kalem satırı çizilir; fazlası "Tümünü gör"de. */
export const OPEN_LINE_CAP = SUMMARY_LIMIT;

export function OpenOrdersTable({ orders, onOpen }: { orders: OpenOrder[]; onOpen?: RowOpen<OpenLineRow> }) {
  const all = orders.flatMap((o) => o.lines.map((line) => ({ order: o.order, line })));
  const shown = all.slice(0, OPEN_LINE_CAP);
  return (
    <>
      <SummaryTable rows={shown} columns={OPEN_COLS} rowKey={(r) => r.line.lineId} onRowClick={onOpen} />
      {all.length > shown.length && (
        <p className="text-xs text-muted-foreground">+{all.length - shown.length} kalem daha</p>
      )}
    </>
  );
}

const SHIP_COLS: Column<ShipmentListItem>[] = [
  { header: "Sevk no", cell: (s) => <span className="font-mono">{s.shipmentNo}</span> },
  { header: "Sevk tarihi", cell: (s) => day(s.dispatchedAt) },
  { header: "Şube", cell: (s) => <Clip text={s.branch?.name ?? ""} />, className: "w-full" },
  { header: "Top", cell: (s) => num(s._count.rolls, 0), align: "right" },
  { header: "Metre", cell: (s) => num(s.totalMeters), align: "right" },
  { header: "Kg", cell: (s) => (s.totalKg > 0 ? num(s.totalKg) : "—"), align: "right" },
  { header: "İade", cell: (s) => (s._count.returns > 0 ? `${s._count.returns} top` : "—"), align: "right" },
];

export function ShipmentsTable({ rows, onOpen }: { rows: ShipmentListItem[]; onOpen?: RowOpen<ShipmentListItem> }) {
  return <SummaryTable rows={rows} columns={SHIP_COLS} rowKey={(s) => `${s.kind}:${s.id}`} onRowClick={onOpen} />;
}

const RETURN_COLS: Column<ReturnRow>[] = [
  { header: "İade no", cell: (r) => <span className="font-mono">{r.returnNo ?? "—"}</span> },
  { header: "Tarih", cell: (r) => day(r.createdAt) },
  { header: "Sevk no", cell: (r) => <span className="font-mono">{r.fromShipment?.shipmentNo ?? "—"}</span> },
  { header: "Kumaş", cell: (r) => <Clip text={r.item?.name ?? ""} />, className: "w-full" },
  { header: "Renk", cell: (r) => <Clip text={r.color?.name ?? ""} w="max-w-[120px] @4xl:max-w-[220px]" /> },
  { header: "Metre", cell: (r) => num(r.qty), align: "right" },
  { header: "Neden", cell: (r) => <Clip text={r.reason?.name ?? r.reasonText ?? ""} w="max-w-[140px] @4xl:max-w-[260px]" /> },
];

export function ReturnsTable({ rows }: { rows: ReturnRow[] }) {
  return <SummaryTable rows={rows} columns={RETURN_COLS} rowKey={(r) => r.id} />;
}

const PROFILE_COLS: Column<CustomerOrderProfileRow>[] = [
  { header: "En sık kumaş", cell: (p) => <Clip text={p.topItemName ?? ""} />, className: "w-full" },
  { header: "En sık renk", cell: (p) => <Clip text={p.topColorName ?? ""} w="max-w-[140px] @4xl:max-w-[260px]" /> },
  { header: "En", cell: (p) => (p.topWidth == null ? "—" : num(p.topWidth, 0)), align: "right" },
  { header: "Son sipariş", cell: (p) => day(p.lastOrderDate) },
];

export function OrderProfileTable({ rows }: { rows: CustomerOrderProfileRow[] }) {
  return <SummaryTable rows={rows} columns={PROFILE_COLS} rowKey={(p) => p.customerId} />;
}
