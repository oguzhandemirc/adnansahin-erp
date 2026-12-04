import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Factory, Ruler, ScanSearch } from "lucide-react";
import { ListPickerModal } from "@/components/forms/ListPickerModal";
import { Label } from "@/components/ui/label";
import { DetailTable, MetricCard, ReportDateFilter, ReportExportBar, ReportFilterNotes, ReportPageLayout } from "../_components";
import { fmtDate, fmtInt, fmtNum, fmtPercent } from "../_components/formatters";
import { useReportDateRange } from "../_hooks/useReportDateRange";
import { isEmptySourceMachineReport, orderSourceMachineRows, sourceMachineReportApi, summaryHint, type SourceMachineSummary } from "./sourceMachine";
import { sourceMachineColumns } from "./sourceMachineColumns";
import { buildSourceMachineExport } from "./sourceMachineExport";

const MACHINE_PARAM = "sourceMachineId";

/** Özet şeridi — ham top, giriş metresi, KK1 sorunlu top, sonraki aşama hatalı top. */
function SourceMachineSummaryStrip({ o, isLoading }: { o: SourceMachineSummary | undefined; isLoading: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <MetricCard label="Ham top" value={fmtInt(o?.hamTop)} hint="Dönemde KK1'den giren" icon={Factory} isLoading={isLoading} />
      <MetricCard label="Giriş metresi" value={o ? `${fmtNum(o.girisMetre)} m` : "—"} icon={Ruler} isLoading={isLoading} />
      <MetricCard
        label="KK1 sorunlu top"
        value={fmtInt(o?.kk1SorunluTop)}
        hint={o ? summaryHint(o.kk1SorunOrani === null ? null : fmtPercent(o.kk1SorunOrani), o.kk1SorunAdedi, `${fmtInt(o.kk1SorunAdedi)} sorun işareti`) : undefined}
        icon={ScanSearch}
        tone={o && o.kk1SorunluTop > 0 ? "warn" : "neutral"}
        isLoading={isLoading}
      />
      <MetricCard
        label="Sonraki aşama hatalı top"
        value={fmtInt(o?.hataliTop)}
        hint={o ? summaryHint(o.hataOrani === null ? null : fmtPercent(o.hataOrani), o.hataAdedi, `${fmtInt(o.hataAdedi)} hata kaydı`) : undefined}
        icon={AlertTriangle}
        tone={o && o.hataliTop > 0 ? "bad" : "neutral"}
        isLoading={isLoading}
      />
    </div>
  );
}

export function SourceMachineScorecardPage() {
  const { params, dateFrom, dateTo } = useReportDateRange("quality/source-machine");
  const [searchParams, setSearchParams] = useSearchParams();
  const machineId = searchParams.get(MACHINE_PARAM) || null;
  const setMachine = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set(MACHINE_PARAM, id);
    else next.delete(MACHINE_PARAM);
    setSearchParams(next, { replace: true });
  };

  const query = useQuery({
    queryKey: ["reports", "quality", "source-machine", params, machineId],
    queryFn: () => sourceMachineReportApi.get({ ...params, ...(machineId ? { sourceMachineId: machineId } : {}) }),
    enabled: Boolean(params.dateFrom && params.dateTo),
    staleTime: 30_000,
  });

  const report = query.data?.data;
  const options = useMemo(
    () => (query.data?.meta?.secenekler?.sourceMachineId ?? []).map((o) => ({ id: o.id ?? "", label: o.ad, sub: o.kod ?? null })),
    [query.data],
  );
  const machineLabel = machineId ? (options.find((o) => o.id === machineId)?.label ?? machineId) : null;
  const rows = useMemo(() => (report && !isEmptySourceMachineReport(report) ? orderSourceMachineRows(report.satirlar) : []), [report]);
  const periodLabel = `${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
  const spec = useMemo(
    () => () => (report ? buildSourceMachineExport({ report, periodLabel, machineLabel }) : null),
    [report, periodLabel, machineLabel],
  );

  return (
    <ReportPageLayout
      reportKey="quality/source-machine"
      title="Makine Karnesi"
      description="Ham topun çıktığı makineye göre KK1'de görülen sorunlar ve sonraki aşamalarda bulunan hatalar. Top, döneme KK1 giriş tarihiyle girer; oranlar ham top sayısı üzerinden."
      filters={
        <div className="flex flex-wrap items-end gap-3 border-b px-4 py-3">
          <ReportDateFilter reportKey="quality/source-machine" bare />
          <div className="space-y-1">
            <Label htmlFor="source-machine-filter" className="text-xs text-muted-foreground">Makine</Label>
            <ListPickerModal
              id="source-machine-filter"
              value={machineId}
              onChange={setMachine}
              options={options}
              title="Makine seç"
              noneLabel="Tümü"
              emptyLabel="Bu dönemde makinesi girilmiş top yok."
            />
          </div>
        </div>
      }
      actions={<ReportExportBar disabled={!report} buildSpec={spec} />}
    >
      <ReportFilterNotes notes={machineLabel ? [`FİLTRE — Makine: ${machineLabel}.`] : []} />
      <SourceMachineSummaryStrip o={report?.ozet} isLoading={query.isLoading} />
      <DetailTable
        title="Makine bazında"
        description="KK1 sorunu: operatörün KK1'de işaretlediği gözlem. Sonraki aşama hatası: kesim/kalite adımlarında topa (ya da ondan doğan toplara) yazılan hata. Soluk satırlar makineye bağlanamayanlardır; ayrıntı için satır adının üstünde bekleyin."
        data={rows}
        columns={sourceMachineColumns}
        isLoading={query.isLoading}
        emptyLabel="Bu dönemde KK1'den giren ham top yok"
      />
    </ReportPageLayout>
  );
}
