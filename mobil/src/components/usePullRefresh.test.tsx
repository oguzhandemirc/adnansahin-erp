import { readFileSync } from 'fs';
import { join } from 'path';
import { RefreshControl } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import Toast from 'react-native-toast-message';
import type { ManualRefresh } from '../hooks/useManualRefresh';
import { colors } from '../theme';
import { usePullRefresh } from './usePullRefresh';

jest.mock('react-native-toast-message', () => ({ __esModule: true, default: { show: jest.fn() } }));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));

// Negatif sondalar koşuldu (2026-12-02): `usePullRefresh` içindeki `useRefreshFeedback` çağrısı silindi →
// "hata bitişinde toast" ve "başarı bitişinde" testleri kırıldı; `SevkPartiScreen`e `RefreshButton` adı
// eklendi → "SevkPartiScreen.tsx" testi kırıldı.

const base = (over: Partial<ManualRefresh> = {}): ManualRefresh => ({
  refreshing: false,
  isError: false,
  onRefresh: jest.fn(),
  ...over,
});

describe('usePullRefresh', () => {
  beforeEach(() => jest.mocked(Toast.show).mockClear());

  it('RefreshControl: aynı onRefresh, refreshing ve uygulama ana rengi', () => {
    const r = base({ refreshing: true });
    const { result } = renderHook(() => usePullRefresh(r));
    const el = result.current;
    expect(el.type).toBe(RefreshControl);
    expect(el.props.onRefresh).toBe(r.onRefresh);
    expect(el.props.refreshing).toBe(true);
    expect(el.props.colors).toEqual([colors.brand]);
  });

  it('hata bitişinde toast (düğmeyle aynı: "Yenileme başarısız" + mesaj)', () => {
    const { rerender } = renderHook((r: ManualRefresh) => usePullRefresh(r), { initialProps: base({ refreshing: true }) });
    rerender(base({ refreshing: false, isError: true, errorMessage: 'Çevrimdışı — internet bağlantısı yok' }));
    expect(Toast.show).toHaveBeenCalledWith({ type: 'error', text1: 'Yenileme başarısız', text2: 'Çevrimdışı — internet bağlantısı yok' });
  });

  it('başarı bitişinde başarı mesajı; yenileme olmadan toast yok', () => {
    const { rerender } = renderHook((r: ManualRefresh) => usePullRefresh(r), { initialProps: base({ successMessage: 'Liste güncellendi' }) });
    rerender(base({ successMessage: 'Liste güncellendi' }));
    expect(Toast.show).not.toHaveBeenCalled();
    rerender(base({ refreshing: true, successMessage: 'Liste güncellendi' }));
    rerender(base({ refreshing: false, successMessage: 'Liste güncellendi' }));
    expect(Toast.show).toHaveBeenCalledWith({ type: 'success', text1: 'Liste güncellendi' });
  });
});

describe('Sevkiyat ekranlarında başlık yenile düğmesi yok, çek-bırak var', () => {
  const dir = join(__dirname, '..', 'screens', 'Modules', 'TartiPaket');
  const read = (f: string) => readFileSync(join(dir, f), 'utf8');
  it.each(['TartiPaketScreen.tsx', 'SevkPartiScreen.tsx', 'SackSearchScreen.tsx'])('%s', (f) => {
    const src = read(f);
    expect(src).not.toMatch(/RefreshButton/);
    expect(src).toMatch(/usePullRefresh|<CustomerGateList/);
  });
  it('liste bileşenleri refreshControl bağlar', () => {
    for (const f of ['CustomerGateList.tsx', 'LotPackingBody.tsx', 'SevkPartiScreen.tsx', 'SackSearchScreen.tsx']) {
      expect(read(f)).toMatch(/refreshControl=\{refreshControl\}/);
    }
  });
  it('Paketleme: düğme yalnız eski (parti dışı) görünümde', () => {
    // Parti görünümünde başlıkta yalnız ⋮ (parti menüsü ya da havuz menüsü), yenile düğmesi yok.
    expect(read('PaketlemeScreen.tsx')).toMatch(/lotView \? \(\s*\(lotMenu\.menuButton \?\? poolMenu\.menuButton\)\s*\) : \(\s*<RefreshButton/);
  });
});
