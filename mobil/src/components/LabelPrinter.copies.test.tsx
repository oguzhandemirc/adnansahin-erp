// =============================================================================
// Bekçi: LabelPrinter kopya adedi aktarımı (2026-12-03 "tekrar bas adedi")
// =============================================================================
// • `copies` verilmezse istekte `copies` parametresi HİÇ YOK → backend sistem
//   ayarını (`labelCopies`) basar. Mor kes+bas düğmesi ve tüm otomatik yollar
//   bu daldan geçer — bugünkü davranışın kendisi.
// • `copies` verilirse hem HTML (`/labels/rolls/:id/html`) hem BT native
//   (`getRollNative`) yoluna aynı sayı gider.
// Negatif sondalar (2026-12-03 elle ölçüldü):
//   ① HTML params'taki `copies` satırı silinince "HTML yolu adet taşır" kırmızı.
//   ② native çağrıda `jobContext` yalın geçilince "BT yolu adet taşır" kırmızı.
//   ③ HTML params'a koşulsuz `copies: String(jobCopies ?? 2)` yazılınca
//      "adet yoksa parametre gitmez" kırmızı.
// =============================================================================
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { LabelPrinter } from './LabelPrinter';
import type { Roll } from '../types/models';

const mockApiGet = jest.fn();
jest.mock('../services/api', () => ({
  apiClient: { get: (...a: unknown[]) => mockApiGet(...a) },
}));
const mockGetRollNative = jest.fn();
jest.mock('../services/label.service', () => ({
  labelService: {
    seedSnapshot: jest.fn(async () => ({})),
    recordPrintEvent: jest.fn(async () => ({})),
    getRollNative: (...a: unknown[]) => mockGetRollNative(...a),
  },
}));
let mockBt = false;
jest.mock('../services/btPrinter.service', () => ({
  isBtPrinterSupported: () => mockBt,
  printRaw: jest.fn(async () => undefined),
  printRawBytes: jest.fn(async () => undefined),
  ensurePrinterPaired: jest.fn(async () => undefined),
}));
jest.mock('../services/peripheral.service', () => ({
  peripheralService: {
    getForSession: jest.fn(async () => [
      { connectionType: 'BLUETOOTH_SPP', address: 'AA:BB', simulate: false },
    ]),
  },
}));
jest.mock('../store/sessionStore', () => ({
  useSessionStore: { getState: () => ({ active: { id: 's1' } }) },
}));
jest.mock('../hooks/useFeatureFlags', () => ({ useMobileRasterEnabled: () => false }));
jest.mock('../services/printHtml', () => ({ printHtml: jest.fn(async () => undefined) }));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 's', Warning: 'w', Error: 'e' },
}));

const ROLL = { id: 'r1', barcode: 'F0101' } as unknown as Roll;

beforeEach(() => {
  mockBt = false;
  mockApiGet.mockReset();
  mockApiGet.mockResolvedValue({ data: '<html></html>' });
  mockGetRollNative.mockReset();
  mockGetRollNative.mockResolvedValue({ content: 'N\r\n', encoding: 'text', language: 'PPLA' });
});

function printOnce(copies?: number) {
  const onDone = jest.fn();
  render(<LabelPrinter roll={ROLL} kind="ROLL_FINISHED" copies={copies} onDone={onDone} />);
  return onDone;
}

describe('HTML yolu (BT yazıcı yok)', () => {
  it('adet yoksa parametre gitmez → backend sistem ayarı (mor düğme / otomatik yol)', async () => {
    const onDone = printOnce();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [url, cfg] = mockApiGet.mock.calls[0];
    expect(url).toBe('/labels/rolls/r1/html');
    expect(cfg.params).not.toHaveProperty('copies');
  });

  it('HTML yolu adet taşır', async () => {
    const onDone = printOnce(1);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mockApiGet.mock.calls[0][1].params.copies).toBe('1');
  });
});

describe('BT native yolu', () => {
  it('BT yolu adet taşır; adet yoksa bağlamda copies yok', async () => {
    mockBt = true;
    const onDone = printOnce(3);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mockGetRollNative.mock.calls[0][2]).toMatchObject({ copies: 3 });
    expect(mockApiGet).not.toHaveBeenCalled();
  });

  it('adet yoksa native bağlamında copies yok', async () => {
    mockBt = true;
    const onDone = printOnce();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const ctx = mockGetRollNative.mock.calls[0][2];
    expect(ctx?.copies).toBeUndefined();
  });
});
