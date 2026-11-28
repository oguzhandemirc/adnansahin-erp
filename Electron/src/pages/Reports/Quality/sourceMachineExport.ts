// Makine Karnesi → dışa aktarım spec'i (Excel · PDF · Yazdır tek kaynaktan).
// Ekrandaki tablo ile AYNI kolonlar; makinesiz satırların açıklaması tablo notuna düşer.

import type { ReportExportSpec } from "../_components/reportExport";
import { fmtNum, fmtPercent } from "../_components/formatters";
import { ROW_KIND_NOTES, fullDefectList, orderSourceMachineRows, rowLabel, type SourceMachineReport } from "./sourceMachine";

export function buildSourceMachineExport(opts: {
  report: SourceMachineReport;
  periodLabel: string;
  machineLabel: string | null;
}): ReportExportSpec {
  const { report, periodLabel, machineLabel } = opts;
  const o = report.ozet;
  return {
    title: "Makine Karnesi",
    subtitle: periodLabel,
    orientation: "landscape",
    meta: [
      ...(machineLabel ? [`SÜZGEÇ — Makine: ${machineLabel}.`] : []),
      `Ham top: ${o.hamTop} · Giriş: ${fmtNum(o.girisMetre)} m`,
      `KK1 sorunlu top: ${o.kk1SorunluTop} (${fmtPercent(o.kk1SorunOrani)})`,
      `Sonraki aşama hatalı top: ${o.hataliTop} (${fmtPercent(o.hataOrani)})`,
    ],
    tables: [
      {
        name: "Makineler",
        columns: [
          { header: "Makine", key: "machine", width: 26 },
          { header: "Top", key: "hamTop", width: 8, numFmt: "#,##0", align: "right" },
          { header: "Metre", key: "girisMetre", width: 12, numFmt: "#,##0.0", align: "right" },
          { header: "KK1 sorunlu top", key: "kk1SorunluTop", width: 14, numFmt: "#,##0", align: "right" },
          { header: "KK1 sorun %", key: "kk1SorunOrani", width: 11, numFmt: "0.0", align: "right" },
          { header: "KK1 sorunları", key: "kk1", width: 40 },
          { header: "Sonraki aşama hatalı top", key: "hataliTop", width: 14, numFmt: "#,##0", align: "right" },
          { header: "Hata %", key: "hataOrani", width: 9, numFmt: "0.0", align: "right" },
          { header: "Hata tipleri", key: "hatalar", width: 40 },
        ],
        rows: orderSourceMachineRows(report.satirlar).map((r) => ({
          machine: rowLabel(r),
          hamTop: r.hamTop ?? "—",
          girisMetre: r.girisMetre ?? "—",
          kk1SorunluTop: r.kk1SorunluTop ?? "—",
          kk1SorunOrani: r.kk1SorunOrani ?? "—",
          kk1: r.kk1SorunluTop === null ? "—" : fullDefectList(r.kk1SorunKirilimi),
          hataliTop: r.hataliTop,
          hataOrani: r.hataOrani ?? "—",
          hatalar: fullDefectList(r.hataTipleri),
        })),
        notes: [
          `Belirtilmemiş: ${ROW_KIND_NOTES.UNSPECIFIED}`,
          `Makinesi bilinmiyor: ${ROW_KIND_NOTES.UNKNOWN}`,
          "Oranlar ham top sayısı üzerinden; top, döneme KK1 giriş tarihiyle girer.",
        ],
      },
    ],
  };
}
