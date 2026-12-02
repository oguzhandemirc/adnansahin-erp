// BEKÇİ — sevk başarı sayfası: tek çıkış (Tamam / ~4 sn), irsaliye basılınca kendiliğinden
// kapanma iptal, uyarı varken kapanmaz. Negatif sonda: `useExit` "yalnız bir kez" bekçisi
// kaldırıldı → "⭐ Tamam + süre tek dönüş" kırmızı (dönüş iki kez = çift pop).
import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithPaper } from '../../../test/render';
import { SevkBasari } from './BasariPage';
import type { ShipmentSuccess } from './sevkBasari';

const mockPrint = jest.fn(async () => undefined);
jest.mock('../../../services/printHtml', () => ({ printHtml: (...a: unknown[]) => mockPrint(...(a as [])) }));
jest.mock('../../../services/shipmentDispatchPrint', () => ({ getShipmentDispatchHtml: jest.fn(async () => '<html></html>') }));

const result: ShipmentSuccess = {
  id: 'sh1',
  shipmentNo: 'SVK0212260003',
  dispatched: true,
  warnings: [],
  totals: { sackCount: 1, rollCount: 4, meters: 432, kg: null },
};

beforeEach(() => {
  jest.useFakeTimers();
  mockPrint.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('SevkBasari', () => {
  it('numara + özet görünür; ~4 sn sonra bir kez döner', () => {
    const onDone = jest.fn();
    renderWithPaper(<SevkBasari result={result} onDone={onDone} />);
    expect(screen.getByText('Sevk edildi')).toBeOnTheScreen();
    expect(screen.getByText('SVK0212260003')).toBeOnTheScreen();
    expect(screen.getByText('1 çuval · 4 top · 432 m')).toBeOnTheScreen();
    act(() => jest.advanceTimersByTime(3999));
    expect(onDone).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('⭐ Tamam + süre tek dönüş (çift pop yok)', () => {
    const onDone = jest.fn();
    renderWithPaper(<SevkBasari result={result} onDone={onDone} />);
    fireEvent.press(screen.getByTestId('sevk-basari-tamam'));
    fireEvent.press(screen.getByTestId('sevk-basari-tamam'));
    act(() => jest.advanceTimersByTime(5000));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('İrsaliye basılınca kendiliğinden kapanma iptal; yazdırma mevcut yoldan', async () => {
    const onDone = jest.fn();
    renderWithPaper(<SevkBasari result={result} onDone={onDone} />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('sevk-basari-irsaliye'));
    });
    act(() => jest.advanceTimersByTime(10_000));
    expect(onDone).not.toHaveBeenCalled();
    expect(mockPrint).toHaveBeenCalledTimes(1);
  });

  it('sunucu uyarısı varsa okunur: kendiliğinden kapanmaz', () => {
    const onDone = jest.fn();
    renderWithPaper(<SevkBasari result={{ ...result, warnings: ['Seçili siparişlere yazılamayan ~5 m'] }} onDone={onDone} />);
    expect(screen.getByText('• Seçili siparişlere yazılamayan ~5 m')).toBeOnTheScreen();
    act(() => jest.advanceTimersByTime(10_000));
    expect(onDone).not.toHaveBeenCalled();
  });
});
