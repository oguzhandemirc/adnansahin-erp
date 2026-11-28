// Makine Hataları → dışa aktarım spec'i (Excel · PDF · Yazdır tek kaynaktan). Sütunlar ekrandaki tabloyla
// AYNI sırada ve başlıkta (`MACHINE_DEFECT_COLUMNS`); ekrandaki "hatalı top / adet" hücresi Excel'de iki
// sayı sütunudur (hesaplanabilsin). Satır sırası ekrandaki sıralamadır.
import type { ReportExportSpec } from "@/pages/Reports/_components/reportExport";
import { fmtDateTime, fmtNum, fmtPercent } from "@/pages/Reports/_components/formatters";
import { ROW_KIND_NOTES, rowLabel, type SourceMachineReport } from "@/pages/Reports/Quality/sourceMachine";
import { MACHINE_DEFECT_COLUMNS } from "./MachineDefectsTable";
import { sortMachineRows, topProblem, type MachineSort } from "./machineDefects";

const header = (key: string): string => MACHINE_DEFECT_COLUMNS.find((c) => c.key === key)?.label ?? key;

export function buildMachineDefectsExport(opts: {
  report: SourceMachineReport;
  periodLabel: string;
  sort: MachineSort;
  filterNotes: string[];
}): ReportExportSpec {
  const { report, periodLabel, sort, filterNotes } = opts;
  const o = report.ozet;
  return {
    title: "Makine Hataları",
    subtitle: periodLabel,
    orientation: "landscape",
    meta: [
      ...filterNotes,
      `Ham top: ${o.hamTop} · Giriş: ${fmtNum(o.girisMetre)} m`,
      `KK1 sorunlu top: ${o.kk1SorunluTop} (${fmtPercent(o.kk1SorunOrani)}) · Sonradan hatalı top: ${o.hataliTop} (${fmtPercent(o.hataOrani)})`,
    ],
    tables: [
      {
        name: "Tezgâhlar",
        columns: [
          { header: header("ad"), key: "ad", width: 26 },
          { header: header("hamTop"), key: "hamTop", width: 9, numFmt: "#,##0", align: "right" },
          { header: header("girisMetre"), key: "girisMetre", width: 11, numFmt: "#,##0.0", align: "right" },
          { header: header("kk1SorunluTop"), key: "kk1SorunluTop", width: 11, numFmt: "#,##0", align: "right" },
          { header: header("kk1SorunAdedi"), key: "kk1SorunAdedi", width: 10, numFmt: "#,##0", align: "right" },
          { header: header("kk1SorunOrani"), key: "kk1SorunOrani", width: 8, numFmt: "0.0", align: "right" },
          { header: "Sonradan hatalı top", key: "hataliTop", width: 12, numFmt: "#,##0", align: "right" },
          { header: "Sonradan hata adedi", key: "hataAdedi", width: 12, numFmt: "#,##0", align: "right" },
          { header: header("hataOrani"), key: "hataOrani", width: 8, numFmt: "0.0", align: "right" },
          { header: header("top"), key: "top", width: 24 },
          { header: header("sonSorunAt"), key: "sonSorunAt", width: 17 },
        ],
        rows: sortMachineRows(report.satirlar, sort).map((r) => {
          const top = topProblem(r);
          return {
            ad: rowLabel(r),
            hamTop: r.hamTop ?? "—",
            girisMetre: r.girisMetre ?? "—",
            kk1SorunluTop: r.kk1SorunluTop ?? "—",
            kk1SorunAdedi: r.kk1SorunAdedi ?? "—",
            kk1SorunOrani: r.kk1SorunOrani ?? "—",
            hataliTop: r.hataliTop,
            hataAdedi: r.hataAdedi,
            hataOrani: r.hataOrani ?? "—",
            top: top ? `${top.ad} (${top.adet})` : "—",
            sonSorunAt: fmtDateTime(r.sonSorunAt ?? null),
          };
        }),
        notes: [
          `Belirtilmemiş: ${ROW_KIND_NOTES.UNSPECIFIED}`,
          `Makinesi bilinmiyor: ${ROW_KIND_NOTES.UNKNOWN}`,
          "Oranlar ham top sayısı üzerinden (%); top, döneme KK1 giriş tarihiyle girer.",
        ],
      },
    ],
  };
}
