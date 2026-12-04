// Ürün Sevk Ekstresi — "bu kumaştan (desen, renk, en) kime ne kadar gönderdik?".
// Gövde (`ProductShipmentStatementBody`) TEK yerde: rapor sayfası URL süzgeciyle, kumaş kartının
// "Sevkler" sekmesi (`Items/ItemShipmentsPanel`) yerel süzgeçle aynı gövdeyi çizer.
import { useMemo, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, Info, Package, Ruler, Truck, Undo2, Users } from "lucide-react";
import { DetailTable, MetricCard, ReportAxisBar, ReportExportBar, ReportFilterNotes, ReportPageLayout } from "../_components";
import { fmtDate, fmtInt, fmtNum } from "../_components/formatters";
import { useReportDateRange } from "../_hooks/useReportDateRange";
import { useAxisNotes, useReportAxes } from "../_hooks/useReportAxes";
import type { AxisKey } from "../_hooks/reportAxisFilters";
import type { ReportResponse } from "../_services/types";
import {
  buildProductShipmentExport,
  GROSS_NOTE,
  omittedNote,
  useProductShipmentStatement,
  type ProductShipmentStatement,
} from "./productShipmentStatement";
import { customerColumnsWithSummary, customerTotalRow, rowColumns, rowTotalRow } from "./productShipmentStatementColumns";
import { CustomerSummaryDialog, type CustomerSummaryTarget } from "./CustomerSummaryDialog";
import { codeName } from "./productShipmentStatement";

/** Sunucu sözleşmesi (`productShipmentStatementQuerySchema`): müşteri + kumaş + renk + en; yön ekseni YOK. */
const AXIS_KEYS = ["itemId", "colorId", "width", "customerId"] as readonly AxisKey[];

interface BodyProps {
  query: UseQueryResult<ReportResponse<ProductShipmentStatement>>;
  notes: string[];
  /** Müşteri satırına tıklama → o müşteriye süz. */
  onCustomerClick: (customerId: string) => void;
  /** Kumaş sabitse (kumaş kartı sekmesi) ekstrenin Kumaş sütunu gizlenir — her satırda aynı ad. */
  hideItemColumn?: boolean;
}

/** Özet şeridi + müşteri kırılımı + ekstre. Sayfa ve kumaş kartı sekmesi bunu çizer. */
export function ProductShipmentStatementBody({ query, notes, onCustomerClick, hideItemColumn = false }: BodyProps) {
  const columns = useMemo(() => (hideItemColumn ? rowColumns.filter((c) => c.id !== "item") : rowColumns), [hideItemColumn]);
  const [summaryTarget, setSummaryTarget] = useState<CustomerSummaryTarget | null>(null);
  const custColumns = useMemo(
    () => customerColumnsWithSummary((r) => setSummaryTarget({ customerId: r.customerId, label: codeName(r.customerCode, r.customerName) })),
    [],
  );
  const st = query.data?.data;
  const s = st?.summary;
  const loading = query.isLoading;
  const omitted = omittedNote(st?.rowsOmitted ?? 0);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ReportFilterNotes notes={notes} />
      <div className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>{GROSS_NOTE}</span>
      </div>
      {query.isError ? (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
          <span>Rapor yüklenemedi.</span>
          <button type="button" className="ml-auto underline" onClick={() => void query.refetch()}>
            Tekrar dene
          </button>
        </div>
      ) : null}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
        <MetricCard label="Toplam top" value={fmtInt(s?.rollCount)} icon={Package} isLoading={loading} />
        <MetricCard label="Toplam metre (brüt)" value={s ? `${fmtNum(s.qty)} m` : "—"} icon={Ruler} isLoading={loading} />
        <MetricCard
          label="İade metresi"
          value={s ? `${fmtNum(s.returnedQty)} m` : "—"}
          hint={s && s.returnedRollCount > 0 ? `${fmtInt(s.returnedRollCount)} top` : undefined}
          icon={Undo2}
          tone={s && s.returnedQty > 0 ? "warn" : "neutral"}
          isLoading={loading}
        />
        <MetricCard label="Sevkiyat" value={fmtInt(s?.shipmentCount)} icon={Truck} isLoading={loading} />
        <MetricCard label="Müşteri" value={fmtInt(s?.customerCount)} icon={Users} isLoading={loading} />
      </div>
      <DetailTable
        title="Müşteri bazında"
        description="Metreye göre azalan. Satıra tıklayınca o müşteriye göre filtrelenir; “Özet” cari özetini açar."
        data={st?.byCustomer ?? []}
        columns={custColumns}
        isLoading={loading}
        emptyLabel="Bu aralıkta sevk yok"
        maxHeight={320}
        totalRow={s ? customerTotalRow(s, true) : undefined}
        onRowClick={(r) => onCustomerClick(r.customerId)}
      />
      {omitted ? (
        <div role="status" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>{omitted}</span>
        </div>
      ) : null}
      <DetailTable
        title="Ekstre"
        description="Belge × kumaş × renk × en; tarihe göre artan."
        data={st?.rows ?? []}
        columns={columns}
        isLoading={loading}
        emptyLabel="Bu aralıkta sevk yok"
        totalRow={s ? rowTotalRow(s, st?.rowsOmitted ?? 0, hideItemColumn) : undefined}
      />
      <CustomerSummaryDialog target={summaryTarget} onClose={() => setSummaryTarget(null)} />
    </div>
  );
}

export function ProductShipmentStatementPage() {
  const { params, dateFrom, dateTo } = useReportDateRange("sales/product-shipment-statement");
  const axes = useReportAxes();
  const query = useProductShipmentStatement({ ...params, ...axes.params });
  const { secenekler, notes } = useAxisNotes(query.data, axes.sel, AXIS_KEYS);
  const st = query.data?.data;
  const periodLabel = `${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
  const spec = useMemo(
    () => () => (st ? buildProductShipmentExport({ st, periodLabel, filterNotes: notes }) : null),
    [st, periodLabel, notes],
  );
  return (
    <ReportPageLayout
      reportKey="sales/product-shipment-statement"
      title="Ürün Sevk Ekstresi"
      description="Kumaş · renk · en filtresiyle müşteriye giden mal — müşteri kırılımı ve belge belge ekstre."
      filters={<ReportAxisBar reportKey="sales/product-shipment-statement" axes={axes} secenekler={secenekler} eksenler={AXIS_KEYS} />}
      actions={<ReportExportBar disabled={!st} buildSpec={spec} />}
    >
      <ProductShipmentStatementBody query={query} notes={notes} onCustomerClick={(id) => axes.set("customerId", [id])} />
    </ReportPageLayout>
  );
}
