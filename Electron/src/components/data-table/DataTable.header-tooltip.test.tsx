// =============================================================================
// DataTable — sütun başlığı baloncuğu (`meta.description`, 2026-11-29)
// =============================================================================
// Açıklama tek yerden çizilir (ortak başlık hücresi); yerel `title` değil, panelin Tooltip
// bileşeni. Üstüne gelince VE klavyeyle odaklanınca açılır; açıklamasız sütunda baloncuk yok.
// =============================================================================
import { describe, it, expect } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { renderWithProviders } from "@/test/render";
import { DataTable } from "./DataTable";

interface Row {
  id: string;
  name: string;
  qty: number;
}

const DESC = "Gönderilen metre ile istenen metre. Örnek: 350 / 1000 = 1000 metre istendi, 350 metresi gönderildi.";
const COLUMNS: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Ad" },
  { accessorKey: "qty", header: "Metre", meta: { label: "Metre", description: DESC } },
];

function Harness() {
  const table = useReactTable({
    data: [{ id: "1", name: "A", qty: 1 }],
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    enableRowSelection: false,
  });
  return <DataTable table={table} />;
}

describe("DataTable başlık baloncuğu", () => {
  it("klavyeyle başlığa odaklanınca açıklama baloncukta açılır", async () => {
    renderWithProviders(<Harness />);
    const th = screen.getByRole("button", { name: /Metre/ });
    th.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(DESC);
  });

  it("üstüne gelince açılır", async () => {
    renderWithProviders(<Harness />);
    const th = screen.getByText("Metre").closest("th")!;
    fireEvent.pointerMove(th, { pointerType: "mouse" });
    await userEvent.setup().hover(th);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(DESC);
  });

  it("açıklaması olmayan sütunda baloncuk yok", async () => {
    renderWithProviders(<Harness />);
    screen.getByText("Ad").closest("th")!.focus();
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
