// =============================================================================
// BEKÇİ — kaydedilmemiş form, yerinde gezinme ve sekme kapatmada SORULMADAN ezilmez
// =============================================================================
// Bağlam: 3bb7dd12 menüyü varsayılan AYNI sekmede açtı; yerinde gezinme sayfayı
// unmount eder. Formlar `useUnsavedChanges` ile sekmeye kirlilik bildirir,
// `unsaved-guard.ts` gezinme/kapatmadan önce sorar (`UnsavedChangesDialog`).
//  g1 kirli + menü sol tık → diyalog (formun adı metinde, odak "Yeni sekmede aç")
//  g2 "Yeni sekmede aç" → yeni sekme; eski sekme, yolu ve formun değeri yerinde
//  g3 "Değişiklikleri at ve geç" → yerinde gezinme
//  g4 "Vazgeç" / Esc → hiçbir şey değişmez
//  g5 kirli değil → diyalog yok, yerinde gezinme
//  g6 kaydet (reset) sonrası → diyalog yok
//  g7 new modu → menü zaten yeni sekme açar, diyalog yok
//  k1 kirli sekmeyi kapatma → onay; Vazgeç ⇒ açık, Kapat ⇒ kapalı
//  k2 toplu kapatma → kirli sekmeler listelenir; kirli olmayan toplu kapatma sorusuz
//  f1 diyalog sunucusu yoksa → FAIL-CLOSED (gezinme olmaz)
// ⭐ NEGATİF SONDA (ölçüldü 2026-12-03):
//  ① `openTopLevel` same dalı çıplak `store.navigateActive`e geri alınınca g1 g2 g3 g4(×2) f1 KIRMIZI (6/11).
//  ② `closeTabsWithUndo` kapıyı atlayıp doğrudan kapatınca k1 + k2 KIRMIZI (2/11).
//  ③ `useUnsavedChanges` effect'i `dirty` false'ta kaydı silmeyince (cleanup kaldırıldı) g6 KIRMIZI (1/11).
//  ④ `guardedNavigateActive` kirli olmasa da sorunca g5 + g6 KIRMIZI (2/11).
// =============================================================================
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import type { TabOpenMode } from "@/types/preferences";

vi.mock("@/components/layout/tabs/tab-routers", () => ({
  getTabRouter: vi.fn(),
  navigateTabRouter: vi.fn(() => true),
  goBackTabRouter: vi.fn(() => true),
  disposeTabRouter: vi.fn(),
}));

let forcedMode: TabOpenMode = "same";
vi.mock("@/providers/PreferencesProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/providers/PreferencesProvider")>();
  return { ...actual, useTabOpenMode: () => forcedMode };
});

const { useTabsStore } = await import("@/store/tabs");
const { useTabTarget, openTopLevel } = await import("./use-tab-target");
const { useUnsavedChanges, isTabUnsaved, resetUnsavedForTests } = await import("./unsaved-changes");
const { closeTabsWithUndo } = await import("./close-with-undo");
const { UnsavedChangesDialog } = await import("./UnsavedChangesDialog");
const { TabIdProvider } = await import("./tab-active");

const ORDERS = "/operations/orders";
const WO_NEW = "/operations/work-orders/new";
const st = () => useTabsStore.getState();
const activePath = () => st().tabs.find((t) => t.id === st().activeId)?.path;
const TITLE = "Kaydedilmemiş değişiklikler var";

function MenuItem() {
  const target = useTabTarget(ORDERS);
  return (
    <button type="button" {...target}>
      menü
    </button>
  );
}

function TestForm({ label }: { label: string }) {
  const form = useForm<{ name: string }>({ defaultValues: { name: "" } });
  useUnsavedChanges(form.formState.isDirty, label);
  return (
    <form onSubmit={form.handleSubmit((v) => form.reset(v))}>
      <input aria-label={label} {...form.register("name")} />
      <button type="submit">Kaydet {label}</button>
    </form>
  );
}

/** Sekme `tabId`de bir form + menü + diyalog sunucusu. */
function renderShell(forms: { tabId: string; label: string }[], withHost = true) {
  render(
    <>
      {forms.map((f) => (
        <TabIdProvider key={f.tabId} value={f.tabId}>
          <TestForm label={f.label} />
        </TabIdProvider>
      ))}
      <MenuItem />
      {withHost && <UnsavedChangesDialog />}
    </>,
  );
}

async function makeDirty(label: string, value = "TEST-dokuma") {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await waitFor(() => expect(Object.values(st().tabs).some((t) => isTabUnsaved(t.id))).toBe(true));
}

/** Onay düğmesi "Kapat" — diyaloğun köşe × düğmesinin erişilebilir adı da "Kapat" (ikonlu olan elenir). */
async function confirmClose(): Promise<HTMLElement> {
  await screen.findByText(TITLE);
  const btn = screen.getAllByRole("button", { name: "Kapat" }).find((b) => !b.querySelector("svg"));
  if (!btn) throw new Error("Kapat onay düğmesi yok");
  return btn;
}

/** Tek sekme: iş emri formu açık ve aktif. */
function startWithForm() {
  st().openTab(WO_NEW, { forceNew: true });
  return st().activeId!;
}

beforeEach(() => {
  useTabsStore.setState({ tabs: [], activeId: null });
  resetUnsavedForTests();
  forcedMode = "same";
});

describe("yerinde gezinme", () => {
  it("g1 · kirli form + menü sol tık → diyalog, formun adı metinde, odak 'Yeni sekmede aç'", async () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
    expect(screen.getByText(/“İş emri formu” kaydedilmedi/)).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Yeni sekmede aç" })));
    expect(activePath()).toBe(WO_NEW); // soru cevaplanmadan gezinme yok
  });

  it("g2 · 'Yeni sekmede aç' → yeni sekme; eski sekme ve form değeri korunur", async () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yeni sekmede aç" }));
    await waitFor(() => expect(st().tabs).toHaveLength(2));
    expect(activePath()).toBe(ORDERS);
    expect(st().tabs.find((t) => t.id === id)?.path).toBe(WO_NEW);
    expect(screen.getByLabelText("İş emri formu")).toHaveValue("TEST-dokuma");
    expect(isTabUnsaved(id)).toBe(true);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it("g3 · 'Değişiklikleri at ve geç' → aktif sekmede yerinde gezinme", async () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    fireEvent.click(await screen.findByRole("button", { name: "Değişiklikleri at ve geç" }));
    await waitFor(() => expect(activePath()).toBe(ORDERS));
    expect(st().tabs).toHaveLength(1);
    expect(st().activeId).toBe(id);
  });

  it.each(["Vazgeç", "Esc"])("g4 · %s → hiçbir şey değişmez", async (how) => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    const cancel = await screen.findByRole("button", { name: "Vazgeç" });
    if (how === "Esc") fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    else fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(st().tabs).toHaveLength(1);
    expect(activePath()).toBe(WO_NEW);
    expect(screen.getByLabelText("İş emri formu")).toHaveValue("TEST-dokuma");
  });

  it("g5 · kirli değilse diyalog yok, yerinde gezinir", () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(activePath()).toBe(ORDERS);
    expect(st().tabs).toHaveLength(1);
  });

  it("g6 · kaydet başarılı (reset) sonrası uyarı yok", async () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    fireEvent.click(screen.getByRole("button", { name: "Kaydet İş emri formu" }));
    await waitFor(() => expect(isTabUnsaved(id)).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(activePath()).toBe(ORDERS);
  });

});

describe("diyalogsuz yollar", () => {
  it("g7 · new modunda menü yeni sekme açar, diyalog yok", async () => {
    forcedMode = "new";
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    fireEvent.click(screen.getByRole("button", { name: "menü" }));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(st().tabs.map((t) => t.path)).toEqual([WO_NEW, ORDERS]);
  });

  it("f1 · diyalog sunucusu yoksa FAIL-CLOSED: gezinme olmaz", async () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }], false);
    await makeDirty("İş emri formu");
    await act(async () => openTopLevel(ORDERS, "same"));
    expect(activePath()).toBe(WO_NEW);
  });
});

describe("sekme kapatma", () => {
  it("k1 · kirli sekmeyi kapatma onay ister; Vazgeç açık bırakır, Kapat kapatır", async () => {
    const id = startWithForm();
    renderShell([{ tabId: id, label: "İş emri formu" }]);
    await makeDirty("İş emri formu");
    act(() => closeTabsWithUndo("self", id));
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Vazgeç" })));
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(st().tabs).toHaveLength(1);

    act(() => closeTabsWithUndo("self", id));
    fireEvent.click(await confirmClose());
    await waitFor(() => expect(st().tabs).toHaveLength(0));
  });

  it("k2 · toplu kapatma kirli sekmeleri listeler; kirli yoksa sorusuz kapatır", async () => {
    const a = startWithForm();
    st().openTab("/operations/rolls", { forceNew: true });
    const b = st().activeId!;
    st().openTab(ORDERS, { forceNew: true });
    const c = st().activeId!;
    renderShell([
      { tabId: a, label: "İş emri formu" },
      { tabId: b, label: "Manuel top girişi" },
    ]);
    await makeDirty("İş emri formu");
    await makeDirty("Manuel top girişi");
    act(() => closeTabsWithUndo("others", c));
    expect(await screen.findByText(/2 sekmede kaydedilmemiş/)).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("İş emri formu");
    expect(items[1]).toContain("Manuel top girişi");
    fireEvent.click(await confirmClose());
    await waitFor(() => expect(st().tabs.map((t) => t.id)).toEqual([c]));

    // Kirli olmayan sekmelerin toplu kapatması bugünkü gibi sorusuz.
    st().openTab("/", { forceNew: true });
    act(() => closeTabsWithUndo("others", c));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(st().tabs.map((t) => t.id)).toEqual([c]);
  });
});
