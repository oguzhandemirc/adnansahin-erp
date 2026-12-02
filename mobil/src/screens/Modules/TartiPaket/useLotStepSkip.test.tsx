import { renderHook } from '@testing-library/react-native';
import { useLotStepSkip } from './useLotStepSkip';

const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ replace: mockReplace }) }));

// BEKÇİ — açık parti yoksa parti adımı `replace` ile havuza geçer (geri → cari listesi).
// Negatif sonda: karar kilitlenmedi → "⭐ bir kez gösterilen adım" kırmızı (parti silinince ekran kaçıyordu).
type Q = Parameters<typeof useLotStepSkip>[1];
const q = (lots: unknown[] | undefined, isFetching = false): Q =>
  ({ data: lots ? { data: lots } : undefined, isFetching, isError: false }) as Q;

beforeEach(() => mockReplace.mockClear());

describe('useLotStepSkip', () => {
  it('açık parti yok → havuz görünümüne replace, ara ekran çizilmez', () => {
    const { result } = renderHook(() => useLotStepSkip('c1', q([])));
    expect(result.current).toBe(false);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('Paketleme', { customerId: 'c1', packingGroupId: 'none' });
  });
  it('yüklenirken bekler (replace yok, ara ekran yok)', () => {
    const { result } = renderHook(() => useLotStepSkip('c1', q(undefined, true)));
    expect(result.current).toBe(false);
    expect(mockReplace).not.toHaveBeenCalled();
  });
  it('⭐ bir kez gösterilen adım sonradan boşalan listede atlanmaz', () => {
    const { result, rerender } = renderHook(({ qq }: { qq: Q }) => useLotStepSkip('c1', qq), { initialProps: { qq: q([{ id: 'l1' }]) } });
    expect(result.current).toBe(true);
    rerender({ qq: q([]) });
    expect(result.current).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
