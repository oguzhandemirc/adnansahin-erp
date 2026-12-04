import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ContentCard } from "./ActivityDetailParts";
import type { SystemLogDetail } from "@/types/systemLog";

const log = (p: Partial<SystemLogDetail>): SystemLogDetail => ({
  id: "l1",
  category: "DOMAIN",
  action: "CREATE",
  tableName: "LABEL_PRINT_EVENT",
  recordId: "r1",
  ipAddress: null,
  createdAt: "2026-12-04T10:00:00.000Z",
  updatedAt: "2026-12-04T10:00:00.000Z",
  user: null,
  oldData: null,
  newData: null,
  ...p,
});

describe("ContentCard — etiket içeriği / kesilen parça", () => {
  it("olay anı içeriği: 'basıldığı andaki bilgi' + alanlar", () => {
    render(<ContentCard log={log({ newData: { event: "LABEL_PRINTED", labelContent: { barcode: "T1", itemName: "PENYE", lengthMeters: 85.5, qualityGrade: "1.KALITE" } } })} />);
    expect(screen.getByText("Etiket içeriği")).toBeTruthy();
    expect(screen.getByText("Etiket basıldığı andaki bilgi.")).toBeTruthy();
    expect(screen.getByText("PENYE")).toBeTruthy();
    expect(screen.getByText("85,5 m")).toBeTruthy();
    expect(screen.queryByText(/BUGÜNKÜ/)).toBeNull();
  });
  it("eski kayıt: güncel bilgi açıkça işaretlenir", () => {
    render(<ContentCard log={log({ newData: { event: "LABEL_PRINTED" }, guncel: { barcode: "T1", colorName: "GRİ" } })} />);
    expect(screen.getByText(/topun BUGÜNKÜ bilgisi/)).toBeTruthy();
    expect(screen.getByText("GRİ")).toBeTruthy();
  });
  it("kesim: 'Kesilen parça' başlığı", () => {
    render(<ContentCard log={log({ tableName: "ROLL", newData: { kind: "TAMBUR_CUT_FROM_OPEN_FABRIC", childRoll: { barcode: "F1", lengthMeters: 30 } } })} />);
    expect(screen.getByText("Kesilen parça")).toBeTruthy();
    expect(screen.getByText("Kesildiği andaki bilgi.")).toBeTruthy();
  });
  it("içerik yoksa kart çizilmez", () => {
    const { container } = render(<ContentCard log={log({ tableName: "SACK", newData: { kind: "WEIGH" } })} />);
    expect(container.innerHTML).toBe("");
  });
});
