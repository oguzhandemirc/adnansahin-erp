// BEKÇİ — Play güncelleme uyarısı görünümü (kullanıcı kararı 2026-12-02):
//   §1 şerit her ekranın üstünde, içerik altına itilir; şerit gelip giderken uygulama ağacı yeniden kurulmaz
//   §2 Play'den kurulmamışsa (karar 'yok') hiçbir şey çizilmez; kilitliyken şerit yok
//   §3 ana menü kartı: indirme sürerken tuş pasif ve yüzdeyi taşır
//   §4 önizleme yalnız geliştirme derlemesinde çizilir; sahte durumları sırayla gösterir, Play çağrısı yapmaz
import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import UpdateFrame, { stripContent } from './UpdateFrame';
import UpdateHeroCard from './UpdateHeroCard';
import UpdateHeroSlot from './UpdateHeroSlot';
import UpdatePreviewRow from './UpdatePreviewRow';
import { UpdateProvider } from './UpdateProvider';
import { UpdateUiContext, type UpdateUi } from './updateUiContext';
import { bannerView, type UpdateBanner } from '../../services/playUpdateBanner';
import { renderWithPaper } from '../../test/render';

const mockUpdate = jest.fn();
const mockRestart = jest.fn();
let mockBanner: UpdateBanner = { kind: 'yok' };
jest.mock('../../hooks/usePlayUpdate', () => ({
  usePlayUpdate: () => ({ decision: 'yok', banner: mockBanner, update: mockUpdate, restart: mockRestart }),
}));
jest.mock('../../services/clientPolicy.service', () => ({
  // Hiç çözülmez: politika testte değişmez (act dışı durum güncellemesi yok).
  politikaOku: jest.fn(() => new Promise(() => {})),
  politikaDegerlendir: () => ({ eski: false, sebep: null }),
  kilitlenmeliMi: () => false,
}));
jest.mock('../motion/Pulse', () => 'Pulse');
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

const metrics = { frame: { x: 0, y: 0, width: 1280, height: 800 }, insets: { top: 24, left: 0, right: 0, bottom: 0 } };

function ui(extra: Partial<UpdateUi> = {}): UpdateUi {
  return {
    banner: { kind: 'var' },
    onAction: jest.fn(),
    policyOld: false,
    locked: false,
    updateMandatory: jest.fn(),
    previewStep: null,
    nextPreview: jest.fn(),
    ...extra,
  };
}

let mounts = 0;
function Probe() {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    mounts += 1;
  }, []);
  return <Text testID="probe-top">{String(insets.top)}</Text>;
}

function frameWith(value: UpdateUi) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <UpdateUiContext.Provider value={value}>
        <UpdateFrame>
          <Probe />
        </UpdateFrame>
      </UpdateUiContext.Provider>
    </SafeAreaProvider>
  );
}

beforeEach(() => {
  mounts = 0;
  mockBanner = { kind: 'yok' };
  mockUpdate.mockClear();
  mockRestart.mockClear();
});

describe('§1 şerit — her ekranda, içerik altına itilir', () => {
  it('yeni sürüm varken şerit + tuş; alttaki ağaca üst güvenli alan 0 (çift boşluk yok)', () => {
    const value = ui();
    render(frameWith(value));
    expect(screen.getByTestId('guncelleme-seridi')).toBeOnTheScreen();
    expect(screen.getByText('Yeni sürüm var')).toBeOnTheScreen();
    expect(screen.getByTestId('probe-top')).toHaveTextContent('0');
    fireEvent.press(screen.getByTestId('guncelleme-seridi-tus'));
    expect(value.onAction).toHaveBeenCalledWith('guncelle');
  });

  it('şerit gelip giderken uygulama ağacı yeniden kurulmaz (gezinme durumu korunur)', () => {
    const r = render(frameWith(ui({ banner: { kind: 'yok' } })));
    expect(screen.queryByTestId('guncelleme-seridi')).toBeNull();
    expect(screen.getByTestId('probe-top')).toHaveTextContent('24');
    r.rerender(frameWith(ui({ banner: { kind: 'iniyor', percent: 40 } })));
    expect(screen.getByText('Yeni sürüm var · iniyor… %40')).toBeOnTheScreen();
    r.rerender(frameWith(ui({ banner: { kind: 'yok' } })));
    expect(mounts).toBe(1);
  });

  it('"Sonra" tuşu yok', () => {
    render(frameWith(ui()));
    expect(screen.queryByText('Sonra')).toBeNull();
  });
});

describe('§2 çizilmeyen durumlar', () => {
  it("NEGATİF: Play'den kurulmamış (karar 'yok') → şerit de kart da yok", () => {
    expect(stripContent(ui({ banner: { kind: 'yok' } }), 0, false)).toBeNull();
    renderWithPaper(
      <UpdateUiContext.Provider value={ui({ banner: { kind: 'yok' } })}>
        <UpdateHeroSlot compact={false} inset={16} />
      </UpdateUiContext.Provider>,
    );
    expect(screen.queryByTestId('guncelleme-karti')).toBeNull();
  });

  it('kilitliyken şerit yok (örtü var)', () => {
    expect(stripContent(ui({ locked: true }), 0, true)).toBeNull();
  });

  it('sürüm eski → bugünkü politika metni, kuyruk sayısıyla', () => {
    expect(stripContent(ui({ policyOld: true, banner: { kind: 'yok' } }), 2, true)?.text).toBe(
      'Sürümünüz eski · 2 kayıt gönderilince güncellenecek',
    );
    expect(stripContent(ui({ policyOld: true, banner: { kind: 'yok' } }), 0, false)?.text).toBe(
      'Sürümünüz eski · Google Play’den güncelleyin',
    );
  });
});

describe('§3 ana menü kartı', () => {
  it('indirme sürerken tuş pasif ve yüzdeyi taşır', () => {
    const view = bannerView({ kind: 'iniyor', percent: 40 });
    if (!view) throw new Error('görünüm yok');
    renderWithPaper(<UpdateHeroCard view={view} onAction={jest.fn()} />);
    expect(screen.getByText('Yeni sürüm var')).toBeOnTheScreen();
    expect(screen.getByText('İniyor… %40')).toBeOnTheScreen();
    expect(screen.getByTestId('guncelleme-karti-tus')).toBeDisabled();
  });

  it('indi + sayım → "Şimdi yeniden başlat (n)" tek büyük tuş', () => {
    const onAction = jest.fn();
    renderWithPaper(
      <UpdateUiContext.Provider value={ui({ banner: { kind: 'hazir', seconds: 8, waitWork: false }, onAction })}>
        <UpdateHeroSlot compact inset={12} />
      </UpdateUiContext.Provider>,
    );
    fireEvent.press(screen.getByText('Şimdi yeniden başlat (8)'));
    expect(onAction).toHaveBeenCalledWith('yeniden-baslat');
  });
});

describe('§4 geliştirme önizlemesi', () => {
  const g = globalThis as unknown as { __DEV__: boolean };
  const dev = g.__DEV__;
  afterEach(() => {
    g.__DEV__ = dev;
  });

  function app() {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <UpdateProvider>
          <UpdateFrame>
            <UpdatePreviewRow />
          </UpdateFrame>
        </UpdateProvider>
      </SafeAreaProvider>
    );
  }

  it('NEGATİF: yayın derlemesinde (__DEV__ false) önizleme satırı hiç çizilmez', () => {
    g.__DEV__ = false;
    renderWithPaper(app());
    expect(screen.queryByTestId('guncelleme-onizleme')).toBeNull();
    expect(screen.queryByTestId('guncelleme-seridi')).toBeNull();
  });

  it('geliştirmede sırayla: var → iniyor %40 → indi + sayım → işiniz bitince → kapalı; Play çağrısı yok', () => {
    g.__DEV__ = true;
    jest.useFakeTimers();
    renderWithPaper(app());
    const next = () => fireEvent.press(screen.getByTestId('guncelleme-onizleme-tus'));
    expect(screen.queryByTestId('guncelleme-seridi')).toBeNull();
    next();
    expect(screen.getByText('Yeni sürüm var')).toBeOnTheScreen();
    next();
    expect(screen.getByText('Yeni sürüm var · iniyor… %40')).toBeOnTheScreen();
    next();
    expect(screen.getByText('Güncelleme kuruluyor — 10… yeniden başlatılacak')).toBeOnTheScreen();
    act(() => jest.advanceTimersByTime(3_000));
    expect(screen.getByText('Güncelleme kuruluyor — 7… yeniden başlatılacak')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('guncelleme-seridi-tus'));
    expect(screen.getByText('Yeni sürüm hazır — işiniz bitince yeniden başlatılacak')).toBeOnTheScreen();
    next();
    expect(screen.queryByTestId('guncelleme-seridi')).toBeNull();
    expect(mockRestart).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
    jest.useRealTimers();
  });
});
