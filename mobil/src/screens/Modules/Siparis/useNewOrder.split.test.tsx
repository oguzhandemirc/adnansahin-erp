// BEKÇİ — Yeni Sipariş "Her kalem ayrı sipariş" (`order.oneLinePerOrder`, 2026-12-03).
//   §1 Bayrak KAPALI → bugünkü: TEK `create`, bütün kalemler tek yükte, tek token.
//   §2 Bayrak AÇIK → N `create` SIRAYLA, her biri tek kalem + farklı token, müşteri/şube/termin kopyalı.
//   §3 Biri düşer → ötekiler açılır ve taslaktan düşer, düşen kalem nedeni (details.code) ile taslakta kalır;
//      "Tekrar Dene" yalnız onu gönderir ve belirsiz hatada AYNI token'la.
//   §4 Saf modül: belirsiz hata kesin 4xx'ten önce gelir.
// Negatif sonda koşuldu: `submitSplit`te `setLines(... okKeys ...)` süzgeci kaldırılınca §3 kırmızı (başaran kalem
// yeniden gönderildi); `splitAttemptOutcome`ta `ambiguous ??` düşürülünce §4 kırmızı.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { orderService } from '../../../services/order.service';
import { useNewOrder } from './useNewOrder';
import { splitAttemptOutcome, type SplitResult } from './orderSplit';

jest.mock('react-native-toast-message', () => ({ __esModule: true, default: { show: jest.fn() } }));
jest.mock('../../../services/order.service', () => ({ orderService: { create: jest.fn() } }));
let mockTok = 0;
jest.mock('../../../offline/barcode', () => ({ generateClientUuid: () => `tok-${++mockTok}` }));

const create = orderService.create as jest.Mock;
const LINE = (itemId: string, quantity: number) => ({ itemId, itemName: `Kumaş ${itemId}`, colorId: null, colorName: null, quantity, unit: 'MT', width: null });
const httpErr = (status: number | undefined, message: string, code?: string) =>
  Object.assign(new Error(message), status ? { status } : {}, code ? { details: { code } } : {});

function setup() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useNewOrder(), { wrapper });
  act(() => {
    hook.result.current.selectCustomer('c1', 'Alfa');
  });
  act(() => {
    hook.result.current.selectBranch('b1', 'Merkez');
    hook.result.current.setDeadlineDays(7);
    hook.result.current.addLine(LINE('i1', 10));
    hook.result.current.addLine(LINE('i2', 20));
    hook.result.current.addLine(LINE('i3', 30));
  });
  return hook;
}

beforeEach(() => {
  mockTok = 0;
  create.mockReset();
});

describe('useNewOrder — her kalem ayrı sipariş', () => {
  it('⭐ §1 bayrak kapalı → tek create, 3 kalem tek yükte', async () => {
    create.mockResolvedValue({ data: { id: 'o1', orderNumber: 'SIP-1' } });
    const { result } = setup();
    act(() => result.current.submit(true));
    await waitFor(() => expect(result.current.result?.orderNumber).toBe('SIP-1'));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].lines).toHaveLength(3);
    expect(result.current.splitCreated).toEqual([]);
  });

  it('⭐ §2 bayrak açık → 3 create sırayla, her biri tek kalem, farklı token, başlık kopyalı', async () => {
    create.mockImplementation(async (p: { lines: { itemId: string }[] }) => ({ data: { id: `o-${p.lines[0].itemId}`, orderNumber: `SIP-${p.lines[0].itemId}` } }));
    const { result } = setup();
    await act(async () => result.current.submit(true, true));
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(create).toHaveBeenCalledTimes(3);
    const sent = create.mock.calls.map((c) => c[0]);
    expect(sent.map((p) => p.lines.map((l: { itemId: string }) => l.itemId))).toEqual([['i1'], ['i2'], ['i3']]);
    expect(new Set(sent.map((p) => p.clientToken)).size).toBe(3);
    for (const p of sent) {
      expect(p.customerId).toBe('c1');
      expect(p.branchId).toBe('b1');
      expect(p.deadline).toBe(sent[0].deadline);
      expect(typeof p.deadline).toBe('string');
    }
    expect(result.current.splitCreated.map((c) => c.orderNumber)).toEqual(['SIP-i1', 'SIP-i2', 'SIP-i3']);
    expect(result.current.lines).toEqual([]);
  });

  it('⭐ §3 biri düşer (ağ) → ötekiler açılır, düşen taslakta + neden; Tekrar Dene yalnız onu AYNI token ile', async () => {
    create.mockImplementation(async (p: { lines: { itemId: string }[] }) => {
      if (p.lines[0].itemId === 'i2') throw httpErr(undefined, 'Ağ hatası');
      return { data: { id: 'x', orderNumber: `SIP-${p.lines[0].itemId}` } };
    });
    const { result } = setup();
    await act(async () => result.current.submit(true, true));
    await waitFor(() => expect(result.current.splitFailed).toHaveLength(1));
    expect(result.current.result).toBeNull();
    expect(result.current.retrying).toBe(true);
    expect(result.current.splitCreated.map((c) => c.orderNumber)).toEqual(['SIP-i1', 'SIP-i3']);
    expect(result.current.lines.map((l) => l.itemId)).toEqual(['i2']);
    expect(result.current.splitFailed[0]?.message).toBe('Ağ hatası');
    const firstTok = create.mock.calls[1][0].clientToken;

    create.mockReset();
    create.mockResolvedValue({ data: { id: 'y', orderNumber: 'SIP-i2' } });
    await act(async () => result.current.submit(true, true));
    await waitFor(() => expect(result.current.result?.orderNumber).toBe('SIP-i2'));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].lines[0].itemId).toBe('i2');
    expect(create.mock.calls[0][0].clientToken).toBe(firstTok);
    expect(result.current.splitCreated.map((c) => c.orderNumber)).toEqual(['SIP-i1', 'SIP-i3', 'SIP-i2']);
  });

  it('§3b kesin 4xx → details.code taşınır', async () => {
    create.mockImplementation(async (p: { lines: { itemId: string }[] }) => {
      if (p.lines[0].itemId === 'i3') throw httpErr(409, 'Kalem kartı pasif', 'ITEM_INACTIVE');
      return { data: { id: 'x', orderNumber: `SIP-${p.lines[0].itemId}` } };
    });
    const { result } = setup();
    await act(async () => result.current.submit(true, true));
    await waitFor(() => expect(result.current.splitFailed).toHaveLength(1));
    expect(result.current.splitFailed[0]).toEqual({ clientId: expect.any(String), message: 'Kalem kartı pasif', code: 'ITEM_INACTIVE' });
  });
});

describe('splitAttemptOutcome', () => {
  it('⭐ §4 belirsiz hata kesin 4xx\'ten önce; hepsi başarılı → ok', () => {
    const fail = (error: unknown): SplitResult => ({ ok: false, key: 'k', message: 'm', code: null, error });
    const net = new Error('timeout');
    const bad = httpErr(400, 'bad');
    expect(splitAttemptOutcome([fail(bad), fail(net)])).toEqual({ ok: false, error: net });
    expect(splitAttemptOutcome([fail(bad)])).toEqual({ ok: false, error: bad });
    expect(splitAttemptOutcome([{ ok: true, key: 'k', order: null }])).toEqual({ ok: true });
  });
});
