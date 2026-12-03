// Dışa aktarım sütun seçimi — saf mantık + tablo adaptörü (gerçek TanStack tablosu, gerçek CSV).
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { loadExportSelection, resolveExportSelection, saveExportSelection } from "./export-columns";
import { buildCsv, resolveTableExportIds, tableExportKey, tableExportOptions } from "./table-export";

type Row = { id: string; code: string; name: string; note: string };
const COLS: ColumnDef<Row>[] = [
  { id: "select", header: "" },
  { id: "code", accessorKey: "code", header: "Kod" },
  { id: "name", accessorKey: "name", header: "Ad" },
  { id: "note", accessorKey: "note", header: "Not" },
  { id: "actions", header: "" },
];
const ROWS: Row[] = [{ id: "1", code: "K-1", name: "Saten", note: "gizli-not" }];

function tableOf(exportKey?: string) {
  return renderHook(() =>
    useReactTable<Row>({
      data: ROWS,
      columns: COLS,
      state: { columnVisibility: { note: false } },
      getCoreRowModel: getCoreRowModel(),
      ...(exportKey ? { meta: { exportKey } } : {}),
    }),
  ).result.current;
}
const header = (csv: string) => csv.replace(/^\uFEFF/, "").split(/\r?\n/)[0];

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("resolveExportSelection", () => {
  const opts = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
    { id: "c", label: "C" },
  ];
  it("hatırlanan seçim yoksa ekrandakiler; ekran sırasıyla", () => {
    expect(resolveExportSelection(opts, ["c", "a"], null)).toEqual(["a", "c"]);
  });
  it("hatırlanan seçim ekrandakini ezer; artık olmayan sütun düşer", () => {
    expect(resolveExportSelection(opts, ["a"], ["c", "silinmis", "b"])).toEqual(["b", "c"]);
  });
  it("hatırlananların hiçbiri kalmadıysa ekrandakilere döner", () => {
    expect(resolveExportSelection(opts, ["a"], ["yok"])).toEqual(["a"]);
  });
});

describe("loadExportSelection / saveExportSelection", () => {
  it("kaydedilen geri okunur", () => {
    saveExportSelection("t:x", ["a", "b"]);
    expect(loadExportSelection("t:x")).toEqual(["a", "b"]);
  });
  it("localStorage atarsa null (okuma) ve sessiz (yazma)", () => {
    vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("erişim yok");
    });
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("kota");
    });
    expect(() => saveExportSelection("t:x", ["a"])).not.toThrow();
    expect(loadExportSelection("t:x")).toBeNull();
  });
  it("bozuk JSON → null", () => {
    window.localStorage.setItem("tekserp.exportColumns:t:x", "{bozuk");
    expect(loadExportSelection("t:x")).toBeNull();
  });
});

describe("tablo adaptörü", () => {
  it("seçenekler gizlileri İÇERİR, select/actions hariç", () => {
    expect(tableExportOptions(tableOf()).map((o) => o.id)).toEqual(["code", "name", "note"]);
  });
  it("seçim verilmezse ekrandakiler (eski davranış)", () => {
    expect(header(buildCsv(tableOf(), ROWS))).toBe("Kod;Ad");
  });
  it("ekranda GİZLİ sütun seçilince dosyaya girer", () => {
    const csv = buildCsv(tableOf(), ROWS, ["code", "name", "note"]);
    expect(header(csv)).toBe("Kod;Ad;Not");
    expect(csv).toContain("gizli-not");
  });
  it("EKRANDAKİ sütun seçimden çıkarılınca dosyaya girmez", () => {
    expect(header(buildCsv(tableOf(), ROWS, ["name"]))).toBe("Ad");
  });
  it("hatırlanan seçim tablo kimliğiyle okunur (seçili-satır indirmesi de buna uyar)", () => {
    const t = tableOf("orders");
    expect(tableExportKey(t)).toBe("t:orders");
    saveExportSelection("t:orders", ["note", "code"]);
    expect(resolveTableExportIds(t)).toEqual(["code", "note"]);
    expect(header(buildCsv(t, ROWS))).toBe("Kod;Not");
  });
  it("localStorage atarsa varsayılan ekrandakiler", () => {
    const t = tableOf("orders");
    saveExportSelection("t:orders", ["note"]); // atmasaydı bu okunurdu
    vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("erişim yok");
    });
    expect(header(buildCsv(t, ROWS))).toBe("Kod;Ad");
  });
});
