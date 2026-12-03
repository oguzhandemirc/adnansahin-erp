import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ActivityFeed } from "./ActivityFeed";
import type { SystemLogListItem } from "@/types/systemLog";

const UUID = "3f1c2a9e-1b2c-4d5e-8f90-a1b2c3d4e5f6";
const base: SystemLogListItem = {
  id: "11111111-2222-4333-8444-555555555555",
  category: "DOMAIN",
  action: "UPDATE",
  tableName: "SACK",
  recordId: UUID,
  ipAddress: null,
  createdAt: "2026-12-03T09:17:00.000Z",
  user: { id: "u1", username: "samet", fullName: "Samet" },
  deviceId: "dev-1",
  deviceName: "Tambur-1 Tablet",
  recordLabel: "ÇV-0123",
  ozet: { kind: "SACK_NOTES", notes: "1" },
  changes: null,
};

describe("ActivityFeed — denetçi satırı", () => {
  it("kim · tablet · saat · cümle; UUID ve tablo adı metin olarak YOK", () => {
    const rows: SystemLogListItem[] = [
      base,
      { ...base, id: "b", tableName: "LABEL_PRINT_EVENT", recordLabel: null, ozet: {}, action: "CREATE", deviceId: null, deviceName: null },
    ];
    const { container } = render(<ActivityFeed items={rows} loading={false} onSelect={() => {}} />);
    const txt = container.textContent ?? "";
    expect(screen.getByText("Tambur-1 Tablet", { exact: false })).toBeTruthy();
    expect(txt).toContain("Samet");
    expect(txt).toContain("12:17");
    expect(txt).toContain("ÇV-0123 çuvalının notu '1' olarak kaydedildi");
    expect(txt).not.toContain(UUID);
    expect(txt).not.toContain("LABEL_PRINT_EVENT");
    expect(txt).not.toMatch(/kaydını (oluşturdu|düzenledi|sildi)/);
  });

  it("boş liste sade metin", () => {
    render(<ActivityFeed items={[]} loading={false} onSelect={() => {}} />);
    expect(screen.getByText(/Bu filtrelere uyan kayıt yok/)).toBeTruthy();
  });
});
