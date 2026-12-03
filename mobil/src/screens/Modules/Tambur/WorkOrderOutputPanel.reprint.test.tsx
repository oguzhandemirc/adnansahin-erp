// =============================================================================
// Bekçi: "Bu işten çıkanlar" mavi yazıcı tuşu — tekrar basma adedi tercihi
// =============================================================================
// 2026-12-03 saha isteği: basılı tut → adet gir → kaydet; o KULLANICININ sonraki
// her kısa "tekrar bas" dokunuşu bu adedi basar. Ölçülenler:
//   • tercih yok → kısa dokunuş adet GÖNDERMEZ (bugünkü davranış, sistem ayarı)
//   • tercih 1 → kısa dokunuş 1 basar; rozet ×1
//   • başka kullanıcı (tercihi yok) → sistem adedi
//   • basılı tut → panel; sınırlar 1..5; geçersizde Kaydet pasif + Türkçe neden
//   • Kaydet → TAZE blob okunup birleştirilir, diğer alanlar silinmez; baskı YOK
//   • Kaydet ve bas → kaydeder + seçilen adetle basar
// Negatif sondalar (2026-12-03 elle ölçüldü):
//   ① panelde `onPress={() => onPrint(r, reprint.copies)}` → `onPrint(r, 2)` yapılınca
//      "tercih yok → adet göndermez" ve "başka kullanıcı" kırmızı.
//   ② hook'ta `readReprintCopiesPref(q.data)` → `null` yapılınca "tercih 1" kırmızı.
//   ③ hook'ta taze `preferencesService.get()` atlanıp `withReprintCopiesPref({}, …)`
//      yazılınca "diğer alanları silmez" kırmızı.
// =============================================================================
import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithPaper } from '../../../test/render';
import WorkOrderOutputPanel from './WorkOrderOutputPanel';
import type { QualityGrade, Roll } from '../../../types/models';

const mockRecent = jest.fn();
jest.mock('../../../services/tambur.service', () => ({
  tamburService: { recentOutputRolls: (...a: unknown[]) => mockRecent(...a) },
}));
jest.mock('../../../store/deviceSettingsStore', () => ({
  useDeviceSettingsStore: (sel: (s: unknown) => unknown) =>
    sel({ tamburOutputCollapsed: false, setTamburOutputCollapsed: () => undefined }),
}));

let mockUserId: string | null = 'u-osman';
jest.mock('../../../store/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) =>
    sel({ user: mockUserId ? { userId: mockUserId } : null, token: 't' }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useLabelCopiesSetting: () => 2,
}));

// Sunucudaki blob'lar kullanıcı başına — PUT tam değiştirme yapar.
const mockServerBlobs: Record<string, Record<string, unknown>> = {};
const mockSave = jest.fn();
jest.mock('../../../services/preferences.service', () => ({
  preferencesService: {
    get: jest.fn(async () => ({ ...(mockServerBlobs[mockUserId ?? ''] ?? {}) })),
    save: (...a: unknown[]) => mockSave(...a),
  },
}));

const grades = [] as unknown as QualityGrade[];
const ROLL = {
  id: 'r1',
  barcode: 'F0101',
  qualityGrade: null,
  initialQty: 48.5,
  createdAt: '2026-12-03T10:00:00.000Z',
} as unknown as Roll;

function renderPanel(onPrint = jest.fn()) {
  renderWithPaper(
    <WorkOrderOutputPanel workOrderId="wo-1" grades={grades} onPrint={onPrint} onUndo={jest.fn()} />,
  );
  return onPrint;
}

beforeEach(() => {
  mockUserId = 'u-osman';
  for (const k of Object.keys(mockServerBlobs)) delete mockServerBlobs[k];
  mockSave.mockReset();
  mockSave.mockImplementation(async (blob: Record<string, unknown>) => {
    mockServerBlobs[mockUserId ?? ''] = blob;
    return blob;
  });
  mockRecent.mockReset();
  mockRecent.mockResolvedValue({
    success: true,
    data: [ROLL],
    pagination: { nextCursor: null, hasMore: false, limit: 100 },
  });
});

describe('kısa dokunuş', () => {
  it('tercih yok → adet GÖNDERMEZ (sistem ayarı), rozet ×2, ipucu görünür', async () => {
    const onPrint = renderPanel();
    await screen.findByText('F0101');
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×2'));
    expect(screen.getByTestId('reprint-copies-hint')).toBeTruthy();
    fireEvent.press(screen.getByTestId('wo-output-print-r1'));
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(onPrint).toHaveBeenCalledWith(ROLL, undefined);
    expect(screen.queryByTestId('reprint-copies-panel')).toBeNull();
  });

  it('tercih 1 → kısa dokunuş 1 basar, rozet ×1, ipucu yok', async () => {
    mockServerBlobs['u-osman'] = { tambur: { reprintCopies: 1 } };
    const onPrint = renderPanel();
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×1'));
    expect(screen.queryByTestId('reprint-copies-hint')).toBeNull();
    fireEvent.press(screen.getByTestId('wo-output-print-r1'));
    expect(onPrint).toHaveBeenCalledWith(ROLL, 1);
  });

  it('başka kullanıcı (kendi tercihi yok) → sistem adedi, adet gitmez', async () => {
    mockServerBlobs['u-osman'] = { tambur: { reprintCopies: 1 } };
    mockUserId = 'u-baska';
    const onPrint = renderPanel();
    await screen.findByText('F0101');
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×2'));
    fireEvent.press(screen.getByTestId('wo-output-print-r1'));
    expect(onPrint).toHaveBeenCalledWith(ROLL, undefined);
  });
});

describe('basılı tut → adet paneli', () => {
  async function openPanel() {
    await screen.findByText('F0101');
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×2'));
    fireEvent(screen.getByTestId('wo-output-print-r1'), 'longPress');
    return screen.getByTestId('reprint-copies-input');
  }

  it('panel sistem adediyle açılır; sınırlar ve Türkçe neden', async () => {
    const onPrint = renderPanel();
    const input = await openPanel();
    expect(input.props.value).toBe('2');
    expect(onPrint).not.toHaveBeenCalled();

    fireEvent.changeText(input, '6');
    expect(screen.getByTestId('reprint-copies-note')).toHaveTextContent('En çok 5 adet');
    expect(screen.getByTestId('reprint-copies-save')).toBeDisabled();
    expect(screen.getByTestId('reprint-copies-save-print')).toBeDisabled();

    fireEvent.changeText(input, '0');
    expect(screen.getByTestId('reprint-copies-note')).toHaveTextContent('En az 1 adet');
    expect(screen.getByTestId('reprint-copies-save')).toBeDisabled();

    fireEvent.changeText(input, '');
    expect(screen.getByTestId('reprint-copies-note')).toHaveTextContent('Adet yazın');

    fireEvent.changeText(input, '4');
    fireEvent.press(screen.getByTestId('reprint-copies-plus'));
    expect(screen.getByTestId('reprint-copies-input').props.value).toBe('5');
    expect(screen.getByTestId('reprint-copies-plus')).toBeDisabled();
    expect(screen.getByTestId('reprint-copies-save')).not.toBeDisabled();

    fireEvent.press(screen.getByTestId('reprint-copies-close'));
    await waitFor(() => expect(screen.queryByTestId('reprint-copies-panel')).toBeNull());
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('Kaydet → taze blob birleştirilir (diğer alanlar kalır), baskı yok; sonra kısa dokunuş 1 basar', async () => {
    // Panelin (Electron) kaydettiği alanlar — tablet bunları SİLMEMELİ.
    mockServerBlobs['u-osman'] = { theme: 'dark', mobileModuleOrder: ['tambur'] };
    const onPrint = renderPanel();
    const input = await openPanel();
    // Önbellek okunduktan SONRA panelden yeni bir alan kaydedildi.
    mockServerBlobs['u-osman'] = { ...mockServerBlobs['u-osman'], accent: 'indigo' };

    fireEvent.press(screen.getByTestId('reprint-copies-minus'));
    expect(input.props.value).toBe('1');
    await act(async () => {
      fireEvent.press(screen.getByTestId('reprint-copies-save'));
    });
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave.mock.calls[0][0]).toEqual({
      theme: 'dark',
      mobileModuleOrder: ['tambur'],
      accent: 'indigo',
      tambur: { reprintCopies: 1 },
    });
    expect(onPrint).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('reprint-copies-panel')).toBeNull());
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×1'));

    fireEvent.press(screen.getByTestId('wo-output-print-r1'));
    expect(onPrint).toHaveBeenCalledWith(ROLL, 1);
  });

  it('Kaydet ve bas → seçilen adetle basar', async () => {
    const onPrint = renderPanel();
    const input = await openPanel();
    fireEvent.changeText(input, '3');
    await act(async () => {
      fireEvent.press(screen.getByTestId('reprint-copies-save-print'));
    });
    await waitFor(() => expect(onPrint).toHaveBeenCalledWith(ROLL, 3));
    expect(mockSave.mock.calls[0][0]).toEqual({ tambur: { reprintCopies: 3 } });
  });

  it('Varsayılana dön → tercih kaldırılır, kısa dokunuş yine adet göndermez', async () => {
    mockServerBlobs['u-osman'] = { theme: 'dark', tambur: { reprintCopies: 1 } };
    const onPrint = renderPanel();
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×1'));
    fireEvent(screen.getByTestId('wo-output-print-r1'), 'longPress');
    await act(async () => {
      fireEvent.press(screen.getByTestId('reprint-copies-reset'));
    });
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave.mock.calls[0][0]).toEqual({ theme: 'dark', tambur: {} });
    await waitFor(() => expect(screen.getByTestId('wo-output-copies-r1')).toHaveTextContent('×2'));
    fireEvent.press(screen.getByTestId('wo-output-print-r1'));
    expect(onPrint).toHaveBeenCalledWith(ROLL, undefined);
  });
});
