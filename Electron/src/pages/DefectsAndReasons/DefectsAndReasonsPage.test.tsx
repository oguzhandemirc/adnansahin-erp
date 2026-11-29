// Hatalar ve Sebepler — sekme seçimi adresle; geri/ileri; izin bazlı sekme
// görünürlüğü; giriş yolunun yönlendirmesi.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";

let perms = new Set<string>();
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({
    hasPermission: (p: string) => perms.has(p),
    hasAnyPermission: (ps: string[]) => ps.some((p) => perms.has(p)),
  }),
}));
let hydrated = true;
vi.mock("@/store/auth", () => ({
  useAuthStore: (sel: (s: { isHydrated: boolean }) => unknown) => sel({ isHydrated: hydrated }),
}));
// Sekme içerikleri kendi testlerinin konusu — burada yalnız HANGİSİNİN bağlandığı ölçülür.
vi.mock("@/pages/DefectTypes/DefectTypesPage", () => ({
  DefectTypesPage: (p: { hideHeader?: boolean }) => <div>defects-body hideHeader={String(p.hideHeader)}</div>,
}));
vi.mock("@/pages/ReasonPresets/ReasonPresetsPage", () => ({
  ReasonPresetsPage: (p: { hideHeader?: boolean }) => <div>reasons-body hideHeader={String(p.hideHeader)}</div>,
}));
vi.mock("@/components/layout/PageHeader", () => ({
  PageHeader: (p: { title: string; actions?: React.ReactNode }) => (
    <header>
      <h1>{p.title}</h1>
      {p.actions}
    </header>
  ),
}));

import { DefectsAndReasonsEntry, DefectsAndReasonsPage } from "./DefectsAndReasonsPage";

let nav: NavigateFunction | null = null;
function Probe() {
  const loc = useLocation();
  nav = useNavigate();
  return <output data-testid="path">{loc.pathname}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/definitions/defects-and-reasons" element={<DefectsAndReasonsEntry />} />
        <Route path="/definitions/defect-types" element={<DefectsAndReasonsPage />} />
        <Route path="/definitions/reason-presets" element={<DefectsAndReasonsPage />} />
        <Route path="/forbidden" element={<div>forbidden-page</div>} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  );
}

const path = () => screen.getByTestId("path").textContent;
const tabNames = () => screen.queryAllByRole("tab").map((t) => t.textContent);

beforeEach(() => {
  perms = new Set(["quality:read", "roll:read"]);
  hydrated = true;
  nav = null;
});

describe("sekme = adres", () => {
  it("eski Hata Tipleri adresi Kumaş Hataları sekmesini açar (tek başlık, açıklama)", () => {
    renderAt("/definitions/defect-types");
    expect(screen.getByRole("heading", { name: "Hatalar ve Sebepler" })).toBeInTheDocument();
    expect(tabNames()).toEqual(["Kumaş Hataları", "İşlem Sebepleri"]);
    expect(screen.getByRole("tab", { name: "Kumaş Hataları" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/Kumaşta görülen kusurlar/)).toBeInTheDocument();
    expect(screen.getByText("defects-body hideHeader=true")).toBeInTheDocument();
    expect(screen.queryByText(/reasons-body/)).toBeNull();
  });

  it("eski Hazır Sebepler adresi İşlem Sebepleri sekmesini açar", () => {
    renderAt("/definitions/reason-presets");
    expect(screen.getByRole("tab", { name: "İşlem Sebepleri" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/işlemleri onaylarken sorulan/)).toBeInTheDocument();
    expect(screen.getByText("reasons-body hideHeader=true")).toBeInTheDocument();
    expect(screen.queryByText(/defects-body/)).toBeNull();
  });

  it("sekme tıklaması adresi değiştirir; geri/ileri aynı sekmeyi geri getirir", async () => {
    renderAt("/definitions/defect-types");
    await userEvent.click(screen.getByRole("tab", { name: "İşlem Sebepleri" }));
    expect(path()).toBe("/definitions/reason-presets");
    expect(screen.getByText(/reasons-body/)).toBeInTheDocument();

    act(() => nav!(-1));
    expect(path()).toBe("/definitions/defect-types");
    expect(screen.getByRole("tab", { name: "Kumaş Hataları" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/defects-body/)).toBeInTheDocument();

    act(() => nav!(1));
    expect(path()).toBe("/definitions/reason-presets");
    expect(screen.getByRole("tab", { name: "İşlem Sebepleri" })).toHaveAttribute("aria-selected", "true");
  });

  it("etkin sekmeye yeniden tıklamak geçmişe adım eklemez", async () => {
    renderAt("/definitions/defect-types");
    await userEvent.click(screen.getByRole("tab", { name: "Kumaş Hataları" }));
    expect(path()).toBe("/definitions/defect-types");
  });
});

describe("izin bazlı sekme görünürlüğü", () => {
  it("yalnız roll:read → yalnız İşlem Sebepleri sekmesi", () => {
    perms = new Set(["roll:read"]);
    renderAt("/definitions/reason-presets");
    expect(tabNames()).toEqual(["İşlem Sebepleri"]);
  });

  it("yalnız quality:read → yalnız Kumaş Hataları sekmesi", () => {
    perms = new Set(["quality:read"]);
    renderAt("/definitions/defect-types");
    expect(tabNames()).toEqual(["Kumaş Hataları"]);
  });
});

describe("giriş yolu (karo/palet)", () => {
  it("ikisine de izin → Kumaş Hataları", () => {
    renderAt("/definitions/defects-and-reasons");
    expect(path()).toBe("/definitions/defect-types");
  });

  it("yalnız roll:read → İşlem Sebepleri", () => {
    perms = new Set(["roll:read"]);
    renderAt("/definitions/defects-and-reasons");
    expect(path()).toBe("/definitions/reason-presets");
    expect(tabNames()).toEqual(["İşlem Sebepleri"]);
  });

  it("hiçbirine izin yok → /forbidden", () => {
    perms = new Set(["station:read"]);
    renderAt("/definitions/defects-and-reasons");
    expect(path()).toBe("/forbidden");
  });

  it("oturum yüklenmeden karar vermez (erken /forbidden yok)", () => {
    perms = new Set();
    hydrated = false;
    renderAt("/definitions/defects-and-reasons");
    expect(path()).toBe("/definitions/defects-and-reasons");
  });
});
