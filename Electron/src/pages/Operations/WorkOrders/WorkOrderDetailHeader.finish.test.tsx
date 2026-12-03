// Başlıkta iptal ve kapatma TEK düğme: "İş emrini bitir" (2026-12-03 kullanıcı: "birbirine çok benzeyen
// iki tuş istemiyorum"). Negatif sonda (kırmızı görüldü): eski "Kapat" düğmesi geri eklenince ve
// canFinish koşulu kaldırılınca (Tamamlandı'da düğme çizilince) ilgili vaka ❌.
import type { ReactNode } from "react";
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { WorkOrder } from "./types";

vi.mock("@/components/PermissionGate", () => ({ PermissionGate: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({ hasPermission: () => true, hasAnyPermission: () => true }),
}));
vi.mock("@/components/RecordInfoButton", () => ({ RecordInfoButton: () => null }));
vi.mock("@/components/RefreshButton", () => ({ RefreshButton: () => null }));
// Kabuk (favori/tercih bağlamı) bu testin konusu değil: başlık + eylemler düz çizilir.
vi.mock("@/components/layout/PageHeader", () => ({
  PageHeader: ({ title, titleExtra, actions }: { title: ReactNode; titleExtra?: ReactNode; actions?: ReactNode }) => (
    <header>
      <h1>{title}</h1>
      {titleExtra}
      {actions}
    </header>
  ),
}));
vi.mock("./service", () => ({ workOrderService: { getFinishPreview: vi.fn(() => new Promise(() => {})) } }));

import { WorkOrderDetailHeader } from "./WorkOrderDetailHeader";

const wo = (status: WorkOrder["status"]) =>
  ({
    id: "w1",
    workOrderNumber: "IE0212260013",
    status,
    type: "ORDER_PRODUCTION",
    steps: [],
    orderLinks: [],
    createdAt: "2026-12-02T06:00:00Z",
    updatedAt: "2026-12-02T06:00:00Z",
  }) as unknown as WorkOrder;

describe("WorkOrderDetailHeader — tek bitir düğmesi", () => {
  it("üretimdeki iş emrinde yalnız 'İş emrini bitir' (Kapat / İptal Et yok)", () => {
    renderWithProviders(<WorkOrderDetailHeader wo={wo("IN_PROGRESS")} onBack={() => {}} />);
    expect(screen.getAllByRole("button", { name: /İş emrini bitir/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Kapat$/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /İptal Et/i })).toBeNull();
  });

  it("tamamlanmış iş emrinde bitir düğmesi çizilmez", () => {
    renderWithProviders(<WorkOrderDetailHeader wo={wo("COMPLETED")} onBack={() => {}} />);
    expect(screen.queryByRole("button", { name: /İş emrini bitir/ })).toBeNull();
  });
});
