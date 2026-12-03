// "Dışa aktar ▾ → Sütunları seç…" modalı: gizli sütun eklenir, ekrandaki çıkarılır, seçim
// hatırlanır, 0 sütunla Aktar kapalı. İndirme fonksiyonu sahte — çağrıldığı sütun kümesi ölçülür.
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";

const xlsx = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
const pdf = vi.fn<(...args: unknown[]) => Promise<boolean>>(async () => true);
vi.mock("@/lib/table-export", async (orig) => ({
  ...(await orig<typeof import("@/lib/table-export")>()),
  exportTableToXlsx: (...a: unknown[]) => xlsx(...a),
  exportTableToPdf: (...a: unknown[]) => pdf(...a),
}));

import { DataTableExportMenu } from "./DataTableExportMenu";

type Row = { id: string; code: string; name: string; note: string };
const COLS: ColumnDef<Row>[] = [
  { id: "code", accessorKey: "code", header: "Kod" },
  { id: "name", accessorKey: "name", header: "Ad" },
  { id: "note", accessorKey: "note", header: "Not" },
];

function tableOf() {
  return renderHook(() =>
    useReactTable<Row>({
      data: [{ id: "1", code: "K", name: "Saten", note: "n" }],
      columns: COLS,
      state: { columnVisibility: { note: false } },
      meta: { exportKey: "test-liste" },
      getCoreRowModel: getCoreRowModel(),
    }),
  ).result.current;
}

const renderMenu = () => {
  const table = tableOf();
  render(
    <MemoryRouter>
      <DataTableExportMenu table={table} exportName="Liste" />
    </MemoryRouter>,
  );
  return table;
};
const idsOf = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls.at(-1)?.[3];

async function openPicker(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
  await user.click(screen.getByRole("menuitem", { name: /Sütunları seç/ }));
  return screen.findByRole("dialog");
}

afterEach(() => {
  vi.restoreAllMocks();
  xlsx.mockClear();
  pdf.mockClear();
  window.localStorage.clear();
});

describe("Dışa aktarılacak sütunlar", () => {
  it("varsayılan ekrandakiler; ekranda gizli sütun seçilince dosyaya girer, ekrandaki çıkarılınca girmez", async () => {
    const user = userEvent.setup();
    const table = renderMenu();
    await openPicker(user);
    expect(screen.getByRole("checkbox", { name: "Kod" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Not" })).not.toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: "Not" }));
    await user.click(screen.getByRole("checkbox", { name: "Ad" }));
    await user.click(screen.getByRole("radio", { name: /PDF/ }));
    await user.click(screen.getByRole("button", { name: "Aktar" }));

    await waitFor(() => expect(pdf).toHaveBeenCalledOnce());
    expect(idsOf(pdf)).toEqual(["code", "note"]);
    // Ekrandaki görünürlük değişmedi.
    expect(table.getColumn("note")?.getIsVisible()).toBe(false);
    expect(table.getColumn("name")?.getIsVisible()).toBe(true);
  });

  it("seçim hatırlanır: menüden doğrudan Excel aynı sütunlarla iner", async () => {
    const user = userEvent.setup();
    renderMenu();
    await openPicker(user);
    await user.click(screen.getByRole("button", { name: "Tümü" }));
    await user.click(screen.getByRole("button", { name: "Aktar" }));
    await waitFor(() => expect(xlsx).toHaveBeenCalledOnce());
    expect(idsOf(xlsx)).toEqual(["code", "name", "note"]);
    expect(JSON.parse(window.localStorage.getItem("tekserp.exportColumns:t:test-liste") ?? "null")).toEqual([
      "code",
      "name",
      "note",
    ]);

    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    expect(screen.getByRole("menuitem", { name: /Sütunları seç/ })).toHaveTextContent("3 / 3");
    await user.click(screen.getByRole("menuitem", { name: /^Excel$/ }));
    await waitFor(() => expect(xlsx).toHaveBeenCalledTimes(2));
    expect(idsOf(xlsx)).toEqual(["code", "name", "note"]);
  });

  it("localStorage atarsa varsayılan ekrandakiler", async () => {
    window.localStorage.setItem("tekserp.exportColumns:t:test-liste", JSON.stringify(["note"])); // atmasaydı bu okunurdu
    vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("erişim yok");
    });
    const user = userEvent.setup();
    renderMenu();
    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    await user.click(screen.getByRole("menuitem", { name: /^Excel$/ }));
    await waitFor(() => expect(xlsx).toHaveBeenCalledOnce());
    expect(idsOf(xlsx)).toEqual(["code", "name"]);
  });

  it("özel seçim kaydedilir; 'Ekrandakiler' + Aktar kaydı SİLER, sonraki Excel ekranı izler (yeni açılan sütun dahil)", async () => {
    const KEY = "tekserp.exportColumns:t:test-liste";
    function Harness({ noteVisible }: { noteVisible: boolean }) {
      const table = useReactTable<Row>({
        data: [{ id: "1", code: "K", name: "Saten", note: "n" }],
        columns: COLS,
        state: { columnVisibility: { note: noteVisible } },
        meta: { exportKey: "test-liste" },
        getCoreRowModel: getCoreRowModel(),
      });
      return <DataTableExportMenu table={table} exportName="Liste" />;
    }
    const user = userEvent.setup();
    const { rerender } = render(<MemoryRouter><Harness noteVisible={false} /></MemoryRouter>);

    // Kayıt yokken sayaç YOK.
    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    expect(screen.getByRole("menuitem", { name: /Sütunları seç/ }).textContent).not.toMatch(/\//);
    await user.click(screen.getByRole("menuitem", { name: /Sütunları seç/ }));
    await screen.findByRole("dialog");
    // Özel seçim: yalnız Kod → kaydedilir, sayaç görünür.
    await user.click(screen.getByRole("checkbox", { name: "Ad" }));
    await user.click(screen.getByRole("button", { name: "Aktar" }));
    await waitFor(() => expect(xlsx).toHaveBeenCalledOnce());
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? "null")).toEqual(["code"]);
    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    expect(screen.getByRole("menuitem", { name: /Sütunları seç/ })).toHaveTextContent("1 / 3");

    // "Ekrandakiler" → Aktar: kayıt silinir, sayaç kalkar.
    await user.click(screen.getByRole("menuitem", { name: /Sütunları seç/ }));
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: "Ekrandakiler" }));
    await user.click(screen.getByRole("button", { name: "Aktar" }));
    await waitFor(() => expect(xlsx).toHaveBeenCalledTimes(2));
    expect(idsOf(xlsx)).toEqual(["code", "name"]);
    expect(window.localStorage.getItem(KEY)).toBeNull();

    // Ekranda "Not" açılır → düz Excel onu da alır (sabit kayıt olsaydı ["code","name"] kalırdı).
    rerender(<MemoryRouter><Harness noteVisible /></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    expect(screen.getByRole("menuitem", { name: /Sütunları seç/ }).textContent).not.toMatch(/\//);
    await user.click(screen.getByRole("menuitem", { name: /^Excel$/ }));
    await waitFor(() => expect(xlsx).toHaveBeenCalledTimes(3));
    expect(idsOf(xlsx)).toEqual(["code", "name", "note"]);
  });

  it("0 sütunla Aktar kapalı; Ekrandakiler kısayolu geri getirir", async () => {
    const user = userEvent.setup();
    renderMenu();
    await openPicker(user);
    await user.click(screen.getByRole("checkbox", { name: "Kod" }));
    await user.click(screen.getByRole("checkbox", { name: "Ad" }));
    expect(screen.getByRole("button", { name: "Aktar" })).toBeDisabled();
    expect(screen.getByText("En az bir sütun seçin.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ekrandakiler" }));
    expect(screen.getByRole("button", { name: "Aktar" })).toBeEnabled();
  });
});
