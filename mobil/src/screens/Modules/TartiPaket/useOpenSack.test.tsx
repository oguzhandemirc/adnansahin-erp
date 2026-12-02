// BEKÇİ — "Yeni Çuval" ortak yolu (saha hatası 2026-12-02: parti adımındaki tuş çuval açmıyor,
// havuza geçip ESKİ çuvalı aktif yapıyordu).
//   §1 Çift dokunuş TEK `openSack` çağrısı; `onOpened` yeni çuvalın kimliğiyle bir kez.
//   §2 Hata: sunucu mesajı toast'ta, `onOpened` ÇAĞRILMAZ (ekran değişmez); kesin 4xx'te token yenilenir.
//   §3 Parti adımının rota parametresi: partisiz havuz + yeni çuval AKTİF.
// Negatif sonda koşuldu: `open()` içindeki uçuş kilidi (`inflight`) kaldırılınca §1 kırmızı
// (2 çağrı); `newSackParams` `activeSackId` vermeyince §3 kırmızı.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';
import Toast from 'react-native-toast-message';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { packingService } from '../../../services/packing.service';
import { useOpenSack } from './useOpenSack';
import { POOL_LOT, newSackParams } from './sevkGiris';

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('react-native-toast-message', () => ({ __esModule: true, default: { show: jest.fn() } }));
jest.mock('../../../services/packing.service', () => ({ packingService: { openSack: jest.fn() } }));
let mockTok = 0;
jest.mock('../../../offline/barcode', () => ({ generateClientUuid: () => `tok-${++mockTok}` }));

const openSack = packingService.openSack as jest.Mock;
const toastShow = Toast.show as jest.Mock;

function setup(onOpened: (id: string) => void | Promise<void>) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(() => useOpenSack({ customerId: 'c1', branchId: null, onOpened }), { wrapper });
}

beforeEach(() => {
  mockTok = 0;
  openSack.mockReset();
  toastShow.mockReset();
});

describe('useOpenSack — "Yeni Çuval"', () => {
  it('⭐ §1 çift dokunuş tek çuval: tek openSack, onOpened yeni kimlikle bir kez', async () => {
    let resolve!: (v: unknown) => void;
    openSack.mockReturnValue(new Promise((r) => (resolve = r)));
    const onOpened = jest.fn();
    const { result } = setup(onOpened);
    act(() => {
      result.current.open();
      result.current.open();
    });
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.open());
    await act(async () => resolve({ data: { id: 's-new', sackNo: 'C-9' } }));
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('s-new'));
    expect(openSack).toHaveBeenCalledTimes(1);
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(openSack.mock.calls[0][0]).toEqual({ customerId: 'c1', branchId: null, clientToken: 'tok-1' });
    await waitFor(() => expect(result.current.pending).toBe(false));
  });

  it('⭐ §2 hata: sunucu mesajı gösterilir, onOpened çağrılmaz; kesin 4xx sonrası yeni deneme taze token', async () => {
    openSack.mockRejectedValueOnce(Object.assign(new Error('Cari pasif'), { status: 400 }));
    const onOpened = jest.fn();
    const { result } = setup(onOpened);
    act(() => result.current.open());
    await waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', text2: 'Cari pasif' })));
    expect(onOpened).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.pending).toBe(false));
    openSack.mockResolvedValueOnce({ data: { id: 's2' } });
    act(() => result.current.open());
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith('s2'));
    expect(openSack.mock.calls[1][0].clientToken).toBe('tok-2');
  });

  it('belirsiz hata (ağ) sonrası yeniden deneme AYNI token — ilk-okutma yolu (`request`) aynı denemeyi paylaşır', async () => {
    openSack.mockRejectedValueOnce(new Error('Network Error'));
    const { result } = setup(jest.fn());
    act(() => result.current.open());
    await waitFor(() => expect(result.current.pending).toBe(false));
    openSack.mockResolvedValueOnce({ data: { id: 's3' } });
    let sid = '';
    await act(async () => {
      sid = await result.current.request();
    });
    expect(sid).toBe('s3');
    expect(openSack.mock.calls[1][0].clientToken).toBe(openSack.mock.calls[0][0].clientToken);
  });
});

describe('§3 parti adımı → Paketleme', () => {
  it('⭐ partisiz havuz + yeni çuval AKTİF', () => {
    expect(newSackParams('c1', 's-new')).toEqual({ customerId: 'c1', packingGroupId: POOL_LOT, activeSackId: 's-new' });
  });
});
