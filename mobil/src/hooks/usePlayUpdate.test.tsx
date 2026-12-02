// BEKÇİ — Play güncelleme kancası, kendiliğinden işler (kullanıcı kararı 2026-12-02):
//   §1 indirildi + boşta + kuyruk boş → 10 sn görünür sayım → completeUpdate BİR kez
//   §2 NEGATİF: kuyrukta kayıt varken asla kendiliğinden kurmaz; şerit "işiniz bitince" der
//   §3 NEGATİF: dokunma sayımı iptal eder; sessizlik dolunca yeniden başlar
//   §4 yeni sürüm boşta bulununca esnek indirme kendiliğinden (bir kez) başlar
//   §5 NEGATİF: Play'den kurulmamışsa Play'e hiç sorulmaz, uyarı yok
//   §6 NEGATİF: iş ekranında ne kadar dokunulmasa da kendiliğinden kurmaz (yarım form silinmesin)
import { AppState } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';

import { usePlayUpdate } from './usePlayUpdate';
import type { PlayQuery } from '../services/playUpdate';

let mockFromPlay = true;
let mockQuery: PlayQuery = { kind: 'indirildi' };
let mockPending = 0;
let mockScreen = 'ModuleSelect';
let mockLastActivity = 0;
const mockComplete = jest.fn(() => true);
const mockStart = jest.fn<Promise<boolean>, [string]>(async () => true);
const mockQueryPlay = jest.fn(async () => mockQuery);

jest.mock('../services/playUpdate', () => ({
  ...jest.requireActual('../services/playUpdate'),
  installedFromPlay: () => mockFromPlay,
  queryPlay: () => mockQueryPlay(),
  startPlayUpdate: (k: string) => mockStart(k),
  completePlayUpdate: () => mockComplete(),
  onPlayEvent: () => () => {},
}));
jest.mock('../navigation/navigationRef', () => ({
  rootNavigationRef: {
    isReady: () => true,
    getCurrentRoute: () => ({ name: mockScreen }),
    addListener: () => () => {},
  },
}));
jest.mock('../offline/pendingStationWrites', () => ({ bekleyenYazimSayisi: () => mockPending }));
jest.mock('../store/lockStore', () => ({
  getLastActivity: () => mockLastActivity,
  withSystemDialog: (fn: () => Promise<unknown>) => fn(),
}));
jest.mock('../store/authStore', () => ({
  useAuthStore: (sel: (s: { token: string | null }) => unknown) => sel({ token: null }),
}));

async function mount() {
  const r = renderHook(() => usePlayUpdate(false));
  await act(async () => {});
  return r;
}

async function advance(ms: number) {
  for (let t = 0; t < ms; t += 1000) {
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
  }
}

beforeEach(() => {
  // RN jest taklidinde currentState bir fonksiyon; uygulama önde.
  (AppState as unknown as { currentState: string }).currentState = 'active';
  jest.useFakeTimers();
  mockFromPlay = true;
  mockQuery = { kind: 'indirildi' };
  mockPending = 0;
  mockScreen = 'ModuleSelect';
  mockLastActivity = Date.now() - 10 * 60_000;
  mockComplete.mockClear();
  mockStart.mockClear();
  mockQueryPlay.mockClear();
});
afterEach(() => jest.useRealTimers());

describe('usePlayUpdate — kendiliğinden işler', () => {
  it('§1 boşta + kuyruk boş: görünür sayımdan sonra bir kez kurar', async () => {
    const r = await mount();
    expect(r.result.current.banner).toEqual({ kind: 'hazir', seconds: 10, waitWork: false });
    await advance(5_000);
    expect(r.result.current.banner).toMatchObject({ kind: 'hazir', seconds: 5 });
    expect(mockComplete).not.toHaveBeenCalled();
    await advance(6_000);
    expect(mockComplete).toHaveBeenCalledTimes(1);
    await advance(5_000);
    expect(mockComplete).toHaveBeenCalledTimes(1);
  });

  it('§2 NEGATİF: kuyrukta kayıt varken asla kendiliğinden kurmaz', async () => {
    mockPending = 2;
    const r = await mount();
    await advance(60_000);
    expect(mockComplete).not.toHaveBeenCalled();
    expect(r.result.current.banner).toEqual({ kind: 'hazir', seconds: null, waitWork: true });
  });

  it('§3 NEGATİF: dokunma sayımı iptal eder, sessizlik dolunca 10’dan yeniden başlar', async () => {
    const r = await mount();
    await advance(4_000);
    mockLastActivity = Date.now();
    await advance(1_000);
    expect(r.result.current.banner).toMatchObject({ kind: 'hazir', seconds: null });
    await advance(8_000);
    expect(mockComplete).not.toHaveBeenCalled();
    await advance(2_000);
    expect(r.result.current.banner).toMatchObject({ kind: 'hazir', seconds: 9 });
  });

  it('§4 yeni sürüm boşta bulununca esnek indirme bir kez kendiliğinden başlar', async () => {
    mockQuery = { kind: 'var', immediateAllowed: true, flexibleAllowed: true, versionCode: 70 };
    const r = await mount();
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledWith('esnek');
    expect(r.result.current.banner).toEqual({ kind: 'var' });
    await advance(20_000);
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it("§5 NEGATİF: Play'den kurulmamışsa sorgu yok, uyarı yok", async () => {
    mockFromPlay = false;
    const r = await mount();
    await advance(20_000);
    expect(mockQueryPlay).not.toHaveBeenCalled();
    expect(r.result.current.banner).toEqual({ kind: 'yok' });
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it('§6 NEGATİF: iş ekranında 10 dk dokunulmasa da kendiliğinden kurmaz', async () => {
    mockScreen = 'Paketleme';
    const r = await mount();
    await advance(60_000);
    expect(mockComplete).not.toHaveBeenCalled();
    expect(r.result.current.banner).toEqual({ kind: 'hazir', seconds: null, waitWork: true });
  });
});
