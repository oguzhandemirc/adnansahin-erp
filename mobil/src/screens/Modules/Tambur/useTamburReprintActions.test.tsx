// =============================================================================
// Bekçi: Tambur "Çıkanlar" penceresinden tekrar basma kişisel adedi taşır
// =============================================================================
// • tercih 1 → "Bas" (reprintLabel) ve "Müşterisiz" (reprintLabelStock) 1 kopya
// • tercih yok → adet GİTMEZ (backend sistem ayarı — bugünkü davranış)
// • yeni doğan topun ilk müşterisiz basımı (printStock) tercih olsa da adetsiz
// Negatif sondalar (2026-12-03 elle ölçüldü):
//   ① reprintLabel'da `{ copies: reprint.copies }` silinince "tercih 1 → Bas 1" kırmızı.
//   ② reprintLabelStock `printStock(roll)` yapılınca "tercih 1 → Müşterisiz 1" kırmızı.
//   ③ printStock `printStock(roll, reprint.copies)` yapılınca "ilk basım adetsiz" kırmızı.
// =============================================================================
import React, { type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useTamburReprintActions } from './useTamburReprintActions';
import type { Roll } from '../../../types/models';

jest.mock('../../../store/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { userId: 'u-osman' }, token: 't' }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useLabelCopiesSetting: () => 2 }));
let mockBlob: Record<string, unknown> = {};
jest.mock('../../../services/preferences.service', () => ({
  preferencesService: { get: jest.fn(async () => mockBlob), save: jest.fn() },
}));

const ROLL = { id: 'r1', barcode: 'F0101', status: 'WAREHOUSE' } as unknown as Roll;

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const startPrint = jest.fn();
  const setLabelContext = jest.fn();
  const printKindForRoll = () => 'ROLL_FINISHED' as const;
  const hook = renderHook(
    () => useTamburReprintActions({ startPrint, setLabelContext, printKindForRoll }),
    { wrapper },
  );
  return { hook, startPrint, setLabelContext };
}

describe('Çıkanlar tekrar basma', () => {
  it('tercih 1 → "Bas" 1 kopya, bağlam yok', async () => {
    mockBlob = { theme: 'dark', tambur: { reprintCopies: 1 } };
    const { hook, startPrint, setLabelContext } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(1));
    hook.result.current.reprintLabel(ROLL);
    expect(setLabelContext).toHaveBeenLastCalledWith(undefined);
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, 'ROLL_FINISHED', { copies: 1 });
  });

  it('tercih 1 → "Müşterisiz" 1 kopya, stok bağlamı', async () => {
    mockBlob = { tambur: { reprintCopies: 1 } };
    const { hook, startPrint, setLabelContext } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(1));
    hook.result.current.reprintLabelStock(ROLL);
    expect(setLabelContext).toHaveBeenLastCalledWith({ stock: true });
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, 'ROLL_FINISHED', { copies: 1 });
  });

  it('tercih yok → adet gitmez (sistem ayarı), rozet ×2', async () => {
    mockBlob = {};
    const { hook, startPrint } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(2));
    hook.result.current.reprintLabel(ROLL);
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, 'ROLL_FINISHED', { copies: undefined });
  });

  it('yeni doğan topun ilk müşterisiz basımı tercih olsa da adetsiz', async () => {
    mockBlob = { tambur: { reprintCopies: 1 } };
    const { hook, startPrint } = setup();
    await waitFor(() => expect(hook.result.current.shownCopies).toBe(1));
    hook.result.current.printStock(ROLL);
    expect(startPrint).toHaveBeenLastCalledWith(ROLL, 'ROLL_FINISHED', { copies: undefined });
  });
});
