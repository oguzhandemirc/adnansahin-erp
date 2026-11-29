// Makine Hataları çıktısı: ekrandaki sütun başlıkları = Excel başlıkları, satır sırası = ekrandaki sıralama.
import { describe, expect, it } from "vitest";
import type { SourceMachineReport, SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import { MACHINE_DEFECT_COLUMNS } from "./MachineDefectsTable";
import { buildMachineDefectsExport } from "./machineDefectsExport";

const row = (ad: string, kk1SorunOrani: number | null, kind: SourceMachineRow["kind"] = "MACHINE"): SourceMachineRow => ({
  kind, machineId: kind === "MACHINE" ? ad : null, machineCode: null, ad, aktif: true,
  hamTop: kind === "UNKNOWN" ? null : 10, girisMetre: 500, hataliTop: 1, hataAdedi: 3, hataOrani: 10, hataTipleri: [{ defectTypeId: "d", ad: "Delik", adet: 3 }],
  kk1SorunluTop: 2, kk1SorunAdedi: 2, kk1SorunOrani, kk1SorunKirilimi: [], sonSorunAt: null,
});
const report: SourceMachineReport = {
  satirlar: [row("Belirtilmemiş", 90, "UNSPECIFIED"), row("Tezgâh 10", 5), row("Tezgâh 2", 30)],
  ozet: { hamTop: 30, girisMetre: 1500, hataliTop: 3, hataAdedi: 9, hataOrani: 10, kk1SorunluTop: 6, kk1SorunAdedi: 6, kk1SorunOrani: 20 },
};

describe("buildMachineDefectsExport", () => {
  const spec = buildMachineDefectsExport({ report, periodLabel: "P", sort: { key: "kk1SorunOrani", dir: "desc" }, filterNotes: ["SÜZGEÇ — X."] });
  const table = spec.tables[0]!;

  it("ekrandaki her sayı/metin sütunu Excel'de aynı başlıkla var (hata top/adet iki sütuna açılır)", () => {
    const headers = table.columns.map((c) => c.header);
    for (const c of MACHINE_DEFECT_COLUMNS.filter((c) => c.key !== "hataliTop")) expect(headers).toContain(c.label);
    expect(headers).toEqual(expect.arrayContaining(["Sonradan hatalı top", "Sonradan hata adedi"]));
  });

  it("satır sırası ekrandaki sıralama; süzgeç notu başlıkta; boş değer '—'", () => {
    expect(table.rows.map((r) => r.ad)).toEqual(["Tezgâh 2", "Tezgâh 10", "Belirtilmemiş"]);
    expect(spec.meta?.[0]).toBe("SÜZGEÇ — X.");
    expect(table.rows[0]!.top).toBe("Delik (3)");
    expect(table.rows[0]!.sonSorunAt).toBe("—");
  });
});
