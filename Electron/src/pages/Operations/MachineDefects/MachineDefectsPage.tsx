// =============================================================================
// MAKİNE HATALARI (Operasyon) — hangi tezgâhın topunda ne sorun çıkıyor?
// =============================================================================
// Kompakt tezgâh tablosu + dar özet şeridi + süzgeç şeridi; satıra tıklanınca yan panelde o tezgâhın son
// hareketleri. Veri Makine Karnesi'nin ucundan (`quality/source-machine`, `report:quality`); süzme sunucuda,
// sıralama istemcide (liste tam). Süzgeç + dönem URL'de yaşar.
// =============================================================================
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageBody, PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { cn } from "@/lib/utils";
import { ReportExportBar } from "@/pages/Reports/_components/ReportExportBar";
import { fmtDate, fmtInt, fmtNum, fmtPercent } from "@/pages/Reports/_components/formatters";
import { useReportDateRange } from "@/pages/Reports/_hooks/useReportDateRange";
import { isEmptySourceMachineReport, type SourceMachineSummary } from "@/pages/Reports/Quality/sourceMachine";
import type { SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import { MachineDefectsFilters, SearchBox } from "./MachineDefectsFilters";
import { MachineDefectsTable } from "./MachineDefectsTable";
import { MachineEventsSheet } from "./MachineEventsSheet";
import { buildMachineDefectsExport } from "./machineDefectsExport";
import {
  buildListParams,
  DEFAULT_SORT,
  eventRowKey,
  filterNotes,
  machineDefectsApi,
  MACHINE_DEFECTS_REPORT_KEY,
  readFilters,
  sortMachineRows,
  toggleSort,
  toPickerOptions,
  writeFilters,
  type MachineDefectFilters,
  type MachineSort,
} from "./machineDefects";

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("font-semibold tabular-nums", warn && "text-amber-700 dark:text-amber-400")}>{value}</span>
      {sub ? <span className="tabular-nums text-muted-foreground">{sub}</span> : null}
    </div>
  );
}

function SummaryStrip({ o, isLoading }: { o: SourceMachineSummary | undefined; isLoading: boolean }) {
  if (isLoading || !o) return <div className="h-5 w-96 animate-pulse rounded bg-muted" aria-hidden />;
  return (
    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs">
      <Stat label="Ham top" value={fmtInt(o.hamTop)} />
      <Stat label="Metre" value={`${fmtNum(o.girisMetre)} m`} />
      <Stat label="KK1 sorunlu" value={`${fmtInt(o.kk1SorunluTop)} top`} sub={o.kk1SorunOrani === null ? undefined : fmtPercent(o.kk1SorunOrani)} warn={o.kk1SorunluTop > 0} />
      <Stat label="Sonradan hatalı" value={`${fmtInt(o.hataliTop)} top`} sub={o.hataOrani === null ? undefined : `${fmtPercent(o.hataOrani)} · ${fmtInt(o.hataAdedi)} hata`} warn={o.hataliTop > 0} />
    </div>
  );
}

function useFilterState() {
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => readFilters(sp), [sp]);
  const setFilters = (f: MachineDefectFilters) => setSp((cur) => writeFilters(cur, f), { replace: true });
  return { filters, setFilters };
}

export function MachineDefectsPage() {
  const range = useReportDateRange(MACHINE_DEFECTS_REPORT_KEY);
  const { filters, setFilters } = useFilterState();
  const [sort, setSort] = useState<MachineSort>(DEFAULT_SORT);
  const [picked, setPicked] = useState<SourceMachineRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const params = range.params;

  const query = useQuery({
    queryKey: ["machine-defects", "list", params, filters],
    queryFn: () => machineDefectsApi.list(buildListParams(params, filters)),
    enabled: Boolean(params.dateFrom && params.dateTo),
    staleTime: 30_000,
  });
  const report = query.data?.data;
  const secenekler = query.data?.meta?.secenekler;
  const options = useMemo(
    () => ({ machines: toPickerOptions(secenekler?.sourceMachineId), types: toPickerOptions(secenekler?.defectTypeId) }),
    [secenekler],
  );
  const emptyPeriod = report ? isEmptySourceMachineReport(report) : false;
  const rows = useMemo(() => (report && !emptyPeriod ? sortMachineRows(report.satirlar, sort) : []), [report, emptyPeriod, sort]);
  const periodLabel = `${fmtDate(range.dateFrom)} – ${fmtDate(range.dateTo)}`;
  const notes = filterNotes(filters, options);
  const spec = () => (report ? buildMachineDefectsExport({ report, periodLabel, sort, filterNotes: notes }) : null);
  const emptyLabel = query.isError
    ? "Liste alınamadı; bağlantıyı denetleyip sayfayı yenileyin."
    : emptyPeriod
      ? "Bu dönemde KK1'den giren ham top yok. Dönemi genişletmeyi deneyin."
      : "Filtrelerle eşleşen tezgâh yok.";

  return (
    <PageShell>
      <PageHeader
        title="Makine Hataları"
        description="Tezgâhlara göre KK1'de görülen sorunlar ve sonradan bulunan hatalar; satıra tıklayınca son hareketler açılır."
        actions={<ReportExportBar disabled={!report || rows.length === 0} buildSpec={spec} />}
      />
      <MachineDefectsFilters range={range} filters={filters} onFilters={setFilters} options={options} />
      <PageBody className="flex min-h-0 flex-col gap-2 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SummaryStrip o={report?.ozet} isLoading={query.isLoading} />
          <SearchBox value={filters.q} onChange={(q) => setFilters({ ...filters, q })} />
        </div>
        <MachineDefectsTable
          rows={rows}
          sort={sort}
          onSort={(k) => setSort((s) => toggleSort(s, k))}
          selectedKey={sheetOpen && picked ? eventRowKey(picked) : null}
          onOpen={(r) => {
            setPicked(r);
            setSheetOpen(true);
          }}
          isLoading={query.isLoading}
          emptyLabel={emptyLabel}
        />
      </PageBody>
      <MachineEventsSheet row={picked ? (rows.find((r) => eventRowKey(r) === eventRowKey(picked)) ?? picked) : null}open={sheetOpen} range={params} periodLabel={periodLabel} filters={filters} onClose={() => setSheetOpen(false)} />
    </PageShell>
  );
}
