// =============================================================================
// BEKÇİ — sekme geçişi GİZLİ sekmenin uzun listesini çekmez (2026-12-03)
// =============================================================================
// ⭐ SINIF: "görünmeyen ekranın isteği". Sekmeler kapanana dek mount kalır; TabHost'un global
//    `refetchQueries({type:"active", stale:true})`ı gizli sekmelerin sorgularını da yakalıyordu.
//    Infinite liste refetch'te YÜKLÜ TÜM SAYFALARI seri çeker — saha 2026-12-03: Siparişler'in
//    9–25 sayfası her sekme geçişinde, kullanıcı o sekmede değilken 1–2 sn içinde çekiliyordu.
// ⭐ TAZELİK KAYBOLMAZ: liste kendi sekmesi etkinleşince bayatsa TÜM sayfalarıyla tazelenir
//    (vaka 1, B); taze ise istek yok (vaka 2). İnfinite olmayan sorgu bugünkü gibi global yoldan
//    tazelenir (K21 — vaka 1, "özet"). Sekme sistemi dışında davranış değişmez (remount bekçisi).
// ⭐ NEGATİF SONDA (2026-12-03, ölçüldü): `useRefetchStaleOnTabActivate`ten
//    `predicate: refetchOnAnyTabSwitch` kaldırılınca vaka 1 kırmızı verir (A için 0 yerine 9
//    istek). `useDataTable`den `useRefetchStaleOnOwnTabActivate` çağrısı kaldırılınca vaka 1
//    kırmızı verir (B için 9 yerine 0 istek).
// =============================================================================
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { useSyncExternalStore, type ReactNode } from "react";
import { useDataTable } from "@/hooks/useDataTable";
import type { CursorPaginatedResponse } from "@/types/api";
import { ActiveTabSourceProvider, TabIdProvider, type ActiveTabSource } from "./tab-active";
import { useRefetchStaleOnTabActivate } from "./tab-refetch";

vi.mock("@/providers/PreferencesProvider", () => ({
  usePreferences: () => ({ prefs: {}, setPreference: () => {} }),
}));

type Row = { id: string };
const PAGES = 9;
const calls = { A: 0, B: 0, ozet: 0 };

function makeFetch(tab: "A" | "B") {
  return (params: { cursor?: string | null }): Promise<CursorPaginatedResponse<Row>> => {
    calls[tab]++;
    const idx = params.cursor ? Number(params.cursor) : 0;
    return Promise.resolve({
      success: true,
      data: [{ id: `${tab}${idx}` }],
      pagination: {
        nextCursor: idx + 1 < PAGES ? String(idx + 1) : null,
        hasMore: idx + 1 < PAGES,
        limit: 100,
        totalEstimate: 900,
      },
    } as never);
  };
}
const FETCH = { A: makeFetch("A"), B: makeFetch("B") };

// TabHost'un ikizi: etkin sekme dış bir kaynakta, global tazeleme aynı hook'la.
let activeId = "A";
const listeners = new Set<(id: string | null) => void>();
const source: ActiveTabSource = {
  subscribe: (cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};
const storeSub = (cb: () => void) => source.subscribe(cb);
function setActive(id: string) {
  activeId = id;
  for (const l of [...listeners]) l(id);
}

const api: Record<string, ReturnType<typeof useDataTable<Row>> | null> = { A: null, B: null };
function List({ tab }: { tab: "A" | "B" }) {
  api[tab] = useDataTable<Row>({ queryKey: `list${tab}`, queryKeyParts: [`list${tab}`], fetchFn: FETCH[tab], columns: [] });
  return null;
}
function Ozet() {
  useQuery({ queryKey: ["ozet"], queryFn: () => ++calls.ozet, staleTime: 15_000 });
  return null;
}
function Host() {
  const id = useSyncExternalStore(storeSub, () => activeId);
  useRefetchStaleOnTabActivate(id);
  return null;
}
function Tab({ id, children }: { id: string; children: ReactNode }) {
  return (
    <TabIdProvider value={id}>
      <MemoryRouter initialEntries={["/"]}>{children}</MemoryRouter>
    </TabIdProvider>
  );
}

const tick = (ms = 80) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

async function mountTwoTabs(qc: QueryClient) {
  const view = render(
    <QueryClientProvider client={qc}>
      <ActiveTabSourceProvider value={source}>
        <Host />
        <Tab id="A">
          <List tab="A" />
          <Ozet />
        </Tab>
        <Tab id="B">
          <List tab="B" />
        </Tab>
      </ActiveTabSourceProvider>
    </QueryClientProvider>,
  );
  await tick();
  for (const t of ["A", "B"] as const) {
    for (let i = 1; i < PAGES; i++) {
      await act(async () => {
        await api[t]!.pagination.loadMore();
      });
    }
  }
  await tick();
  expect([calls.A, calls.B, calls.ozet]).toEqual([PAGES, PAGES, 1]);
  calls.A = calls.B = calls.ozet = 0;
  return view;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  calls.A = calls.B = calls.ozet = 0;
  activeId = "A";
  listeners.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sekme geçişi — gizli sekmenin infinite listesi", () => {
  it("⭐ A→B (ikisi de bayat): A'nın listesi ÇEKİLMEZ, B'ninki tüm sayfalarıyla, özet K21 gibi", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = await mountTwoTabs(qc);
    await tick(16_000); // 15 sn'lik tazelik penceresi dolar (observer stale zamanlayıcısı da)
    expect([calls.A, calls.B, calls.ozet]).toEqual([0, 0, 0]);

    act(() => setActive("B"));
    await tick(300);
    expect(calls.A).toBe(0); // gizli sekme: eskiden 9 seri istek
    expect(calls.B).toBe(PAGES); // kendi sekmesi: TÜM sayfalar (yalnız ilk sayfa DEĞİL)
    expect(calls.ozet).toBe(1); // infinite olmayan sorgu: bugünkü global yol
    view.unmount();
  });

  it("⭐ taze listeye dönüş istek atmaz", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = await mountTwoTabs(qc);
    act(() => setActive("B"));
    await tick(300);
    act(() => setActive("A"));
    await tick(300);
    expect([calls.A, calls.B, calls.ozet]).toEqual([0, 0, 0]);
    view.unmount();
  });
});
