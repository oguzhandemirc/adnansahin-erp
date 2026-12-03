// =============================================================================
// BEKÇİ — menü sol tıkı VARSAYILAN AYNI SEKMEDE açar (2026-12-03 kullanıcı kararı)
// =============================================================================
// İstek: "Her tıkladığımda yeni sekme açıyor; varsayılan tek sekme açsın, sağ tık veya
// ctrl/cmd/shift + tık yeni sekme açsın; aç/kapat yapılabilsin." → tercih `tabs.openMode`.
//  a) `same`: sol tık sekme sayısını ARTIRMAZ, aktif sekmenin yolu değişir; hedef başka
//     sekmede açıksa ona odaklanır (çoğaltma yok).
//  b) ctrl/cmd/shift + tık, orta tık, sağ tık → her iki modda YENİ sekme.
//  c) `new`: 2026-08-17 davranışı (açıksa odakla, değilse yeni sekme).
//  d) Tercih yokken / sağlayıcı yokken / bozuk değerde → `same`.
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03):
//  ① `useTabTarget` sol tıkı eski `openTab(path)`e geri alınınca a1 KIRMIZI (2 sekme).
//  ② `openTopLevel`de "başka sekmede açık" dalı silinip hep `navigateActive` yapılınca
//     a2 KIRMIZI (aynı yol iki sekmede).
//  ③ `DEFAULT_TAB_OPEN_MODE` "new" yapılınca d1 + d2 KIRMIZI.
// =============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { TabOpenMode } from "@/types/preferences";

vi.mock("@/components/layout/tabs/tab-routers", () => ({
  getTabRouter: vi.fn(),
  navigateTabRouter: vi.fn(() => true),
  goBackTabRouter: vi.fn(() => true),
  disposeTabRouter: vi.fn(),
}));

// `undefined` → GERÇEK `useTabOpenMode` (sağlayıcı yok ⇒ varsayılan); aksi halde zorlanan mod.
let forcedMode: TabOpenMode | undefined;
vi.mock("@/providers/PreferencesProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/providers/PreferencesProvider")>();
  return { ...actual, useTabOpenMode: () => forcedMode ?? actual.useTabOpenMode() };
});

const { useTabsStore } = await import("@/store/tabs");
const { useTabTarget, openTopLevel } = await import("./use-tab-target");
const { resolveTabOpenMode } = await import("@/types/preferences");

const ORDERS = "/operations/orders";

function MenuItem({ to }: { to: string }) {
  const target = useTabTarget(to);
  return (
    <button type="button" {...target}>
      menü
    </button>
  );
}

const st = () => useTabsStore.getState();
const activePath = () => st().tabs.find((t) => t.id === st().activeId)?.path;

/** Tek sekme: Anasayfa açık ve aktif. */
function startWithHome() {
  st().openTab("/", { forceNew: true });
}

function renderMenu(to = ORDERS) {
  render(<MenuItem to={to} />);
  return screen.getByRole("button", { name: "menü" });
}

beforeEach(() => {
  useTabsStore.setState({ tabs: [], activeId: null });
  forcedMode = undefined;
});

describe("same modu (varsayılan)", () => {
  it("a1 · sol tık sekme sayısını artırmaz, aktif sekmenin yolu değişir", () => {
    forcedMode = "same";
    startWithHome();
    const homeId = st().activeId;
    fireEvent.click(renderMenu());
    expect(st().tabs).toHaveLength(1);
    expect(st().activeId).toBe(homeId);
    expect(activePath()).toBe(ORDERS);
  });

  it("a2 · hedef başka sekmede açıksa ona odaklanır, çoğaltmaz", () => {
    forcedMode = "same";
    st().openTab(ORDERS, { forceNew: true });
    const ordersId = st().activeId;
    startWithHome();
    fireEvent.click(renderMenu());
    expect(st().tabs).toHaveLength(2);
    expect(st().activeId).toBe(ordersId);
    expect(st().tabs.filter((t) => t.path === ORDERS)).toHaveLength(1);
    // Anasayfa sekmesi yerinde kaldı.
    expect(st().tabs.some((t) => t.path === "/")).toBe(true);
  });

  it("a3 · state'li üst düzey açılış yerinde açar", () => {
    startWithHome();
    openTopLevel(ORDERS, "same", { state: { scanCode: "X" } });
    expect(st().tabs).toHaveLength(1);
    expect(activePath()).toBe(ORDERS);
  });
});

describe.each<TabOpenMode>(["same", "new"])("b · %s modunda yeni sekme kısayolları", (mode) => {
  it.each([
    ["ctrl", { ctrlKey: true }],
    ["cmd", { metaKey: true }],
    ["shift", { shiftKey: true }],
  ])("%s + tık → yeni ve odaklı sekme", (_label, mods) => {
    forcedMode = mode;
    startWithHome();
    fireEvent.click(renderMenu(), mods);
    expect(st().tabs).toHaveLength(2);
    expect(activePath()).toBe(ORDERS);
  });

  it("orta tık → arka planda yeni sekme", () => {
    forcedMode = mode;
    startWithHome();
    const homeId = st().activeId;
    fireEvent(renderMenu(), new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    expect(st().tabs).toHaveLength(2);
    expect(st().activeId).toBe(homeId);
  });

  it("sağ tık → arka planda yeni sekme", () => {
    forcedMode = mode;
    startWithHome();
    const homeId = st().activeId;
    fireEvent.contextMenu(renderMenu());
    expect(st().tabs).toHaveLength(2);
    expect(st().activeId).toBe(homeId);
    expect(st().tabs[1]!.path).toBe(ORDERS);
  });
});

describe("c · new modu (2026-08-17 davranışı)", () => {
  it("sol tık açık değilse yeni sekme açar, eski sekme yerinde kalır", () => {
    forcedMode = "new";
    startWithHome();
    fireEvent.click(renderMenu());
    expect(st().tabs.map((t) => t.path)).toEqual(["/", ORDERS]);
    expect(activePath()).toBe(ORDERS);
  });

  it("sol tık açıksa odaklanır", () => {
    forcedMode = "new";
    st().openTab(ORDERS, { forceNew: true });
    const ordersId = st().activeId;
    startWithHome();
    fireEvent.click(renderMenu());
    expect(st().tabs).toHaveLength(2);
    expect(st().activeId).toBe(ordersId);
  });
});

describe("d · varsayılan", () => {
  it("d1 · tercih/sağlayıcı yokken sol tık aynı sekmede açar", () => {
    startWithHome();
    fireEvent.click(renderMenu());
    expect(st().tabs).toHaveLength(1);
    expect(activePath()).toBe(ORDERS);
  });

  it("d2 · çözücü: yok / boş / bozuk → same; yalnız açık 'new' → new", () => {
    expect(resolveTabOpenMode(undefined)).toBe("same");
    expect(resolveTabOpenMode({})).toBe("same");
    expect(resolveTabOpenMode({ tabs: {} })).toBe("same");
    expect(resolveTabOpenMode({ tabs: { openMode: "garip" as never } })).toBe("same");
    expect(resolveTabOpenMode({ tabs: { openMode: "same" } })).toBe("same");
    expect(resolveTabOpenMode({ tabs: { openMode: "new" } })).toBe("new");
  });
});
