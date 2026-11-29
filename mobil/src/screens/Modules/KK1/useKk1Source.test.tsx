// BEKÇİ — KK1 top kaynağı hook'u (2026-11-30):
//   §1 Son makine cihazda kullanıcı bazında saklanır ve açılışta geri gelir (payload'a girer).
//   §2 Saklı makine listede yoksa (silindi/pasif) sessizce "Makinesiz" + saklı kayıt silinir.
//   §3 Kayıt (onSubmitted): sorun KESİN sıfırlanır, makine KALIR; payload anahtarları aynı.
//   §4 Seçim değişince diske yazılır; null → anahtar silinir.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useKk1Source } from './useKk1Source';

const mockStore = new Map<string, string>();
jest.mock('../../../utils/storage', () => ({
  storage: {
    getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockStore.set(k, v); }),
    deleteItem: jest.fn(async (k: string) => { mockStore.delete(k); }),
  },
}));
jest.mock('../../../store/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { userId: 'u-1' } }),
}));
let mockMachines = [
  { id: 'm7', name: 'TEZGÂH 7' },
  { id: 'm40', name: 'TEZGÂH 40' },
];
jest.mock('../../../services/roll.service', () => ({
  rollService: { sourceMachines: jest.fn(async () => ({ data: mockMachines })) },
}));
jest.mock('../../../services/defectType.service', () => ({
  defectTypeService: { list: jest.fn(async () => ({ data: [{ id: 'd1', name: 'Lekeli' }, { id: 'd2', name: 'Yırtık' }] })) },
}));

const KEY = 'kk1_last_machine_u-1';

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return renderHook(() => useKk1Source({ semiMode: false, doffActive: false }), { wrapper });
}

beforeEach(() => {
  mockStore.clear();
  mockMachines = [
    { id: 'm7', name: 'TEZGÂH 7' },
    { id: 'm40', name: 'TEZGÂH 40' },
  ];
});

describe('useKk1Source — son makine + sorun sıfırlama', () => {
  it('§1 saklı makine açılışta geri gelir ve payload\'a girer', async () => {
    mockStore.set(KEY, 'm40');
    const { result } = setup();
    await waitFor(() => expect(result.current.state.machineLabel).toBe('TEZGÂH 40'));
    expect(result.current.state.machineId).toBe('m40');
    await waitFor(() => expect(result.current.visibility.machine).toBe(true));
    expect(result.current.payload.sourceMachineId).toBe('m40');
  });

  it('§2 saklı makine listede yoksa Makinesiz ve saklı kayıt silinir', async () => {
    mockStore.set(KEY, 'silinmis');
    const { result } = setup();
    await waitFor(() => expect(result.current.visibility.machine).toBe(true));
    expect(result.current.state.machineId).toBeNull();
    expect(result.current.payload.sourceMachineId).toBeUndefined();
    await waitFor(() => expect(mockStore.has(KEY)).toBe(false));
  });

  it('§3 kayıttan sonra sorun sıfır, makine kalır', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.visibility.defect).toBe(true));
    act(() => result.current.setMachine('m7'));
    act(() => result.current.setDefects(['d1', 'd2']));
    expect(result.current.payload).toEqual({ sourceMachineId: 'm7', sourceDefectTypeIds: ['d1', 'd2'] });
    let prev: string[] = [];
    act(() => { prev = result.current.onSubmitted(); });
    expect(prev).toEqual(['d1', 'd2']);
    expect(result.current.state.defectTypeIds).toEqual([]);
    expect(result.current.state.machineId).toBe('m7');
    expect(result.current.payload).toEqual({ sourceMachineId: 'm7' });
  });

  it('§4 seçim diske yazılır, makinesiz seçilince silinir', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.visibility.machine).toBe(true));
    act(() => result.current.setMachine('m7'));
    await waitFor(() => expect(mockStore.get(KEY)).toBe('m7'));
    act(() => result.current.setMachine(null));
    await waitFor(() => expect(mockStore.has(KEY)).toBe(false));
  });
});
