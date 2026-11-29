// BEKÇİ — KK1 "Makine" + "Sorun" TEK kompakt satırı (2026-11-30 son düzen):
//   §1 Sorun türleri doğrudan aç/kapa TUŞU (modal/başlık/yardımcı yazı yok), çoklu seçim;
//      seçili = dolu kırmızı (sourceTones.defect), değil = açık zemin + kırmızı çerçeve;
//      tuşlar tek satırlık YATAY kaydırıcıda.
//   §2 Tavan (5) dolunca seçili olmayan tuşlar kilitli.
//   §3 Makine: yazısız İKON düğmesi (kare, ≥ 60dp) seçim kartını açar; kartta seçim setMachine'e gider.
//   §4 Makine: rulet oturunca ortadaki satırın kimliği setMachine'e gider; "Makinesiz" → null.
//   §5 Görünürlük kapalıysa hiçbir şey çizilmez.
import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import SourcePickers, { MACHINE_LIST_BTN_W, SOURCE_ROW_H } from './SourcePickers';
import { WHEEL_ROW_H } from './MachineWheel';
import { renderWithPaper } from '../../../test/render';
import { sourceTones } from '../../../theme';
import type { Kk1Source } from './useKk1Source';

// Kart kabuğu (AppModal portal + animasyon) bu bekçinin konusu değil: görünürse başlık +
// gövde + alt çubuk düz çizilir (DoffLinkPicker.test PickerModal saplaması emsali).
jest.mock('../../../components/ModuleSheet', () => {
  const RN = jest.requireActual('react-native');
  function ModuleSheetStub(p: { visible: boolean; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
    if (!p.visible) return null;
    return (
      <RN.View>
        <RN.Text>{p.title}</RN.Text>
        {p.children}
        {p.footer}
      </RN.View>
    );
  }
  return { __esModule: true, default: ModuleSheetStub, moduleSheetWidth: (w: number) => w };
});

function fakeSource(over: { machineId?: string | null; machineLabel?: string; defectTypeIds?: string[] } = {}) {
  const setMachine = jest.fn();
  const setDefects = jest.fn();
  const source = {
    visibility: { machine: true, defect: true },
    state: {
      machineId: over.machineId ?? null,
      machineLabel: over.machineLabel ?? '',
      defectTypeIds: over.defectTypeIds ?? [],
    },
    machines: [
      { id: 'm7', name: 'TEZGÂH 7' },
      { id: 'm40', name: 'TEZGÂH 40' },
    ],
    defects: [
      { id: 'd1', name: 'Delik' },
      { id: 'd2', name: 'Leke' },
      { id: 'd3', name: 'Atlama' },
    ],
    setMachine,
    setDefects,
  } as unknown as Kk1Source;
  return { source, setMachine, setDefects };
}

const flat = (el: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(el.props.style as never) ?? {}) as { backgroundColor?: string; borderColor?: string; width?: number; height?: number };

const settle = (u: ReturnType<typeof renderWithPaper>, index: number) =>
  fireEvent(u.getByTestId('kk1-makine-rulet-liste'), 'momentumScrollEnd', {
    nativeEvent: { contentOffset: { x: 0, y: index * WHEEL_ROW_H } },
  });

describe('SourcePickers — Sorun tuşları', () => {
  it('§1 türler bölümde tuş; modal başlığı yok; dokunuş çoklu seçime ekler/çıkarır', () => {
    const { source, setDefects } = fakeSource({ defectTypeIds: ['d1'] });
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.queryByText('Topun sorunu')).toBeNull();
    const on = u.getByTestId('kk1-sorun-tus-d1');
    const off = u.getByTestId('kk1-sorun-tus-d2');
    expect(on.props.accessibilityState).toMatchObject({ selected: true });
    expect(off.props.accessibilityState).toMatchObject({ selected: false });
    expect(flat(on).backgroundColor).toBe(sourceTones.defect.solidBg);
    expect(flat(off).backgroundColor).not.toBe(sourceTones.defect.solidBg);
    expect(flat(off).borderColor).toBe(sourceTones.defect.border);
    fireEvent.press(off);
    expect(setDefects).toHaveBeenLastCalledWith(['d1', 'd2']);
    fireEvent.press(on);
    expect(setDefects).toHaveBeenLastCalledWith([]);
    // Başlık / sayaç / yardımcı yazı yok; tuşlar yatay kaydırıcıda, satır yüksekliğinde.
    expect(u.queryByText('Sorun')).toBeNull();
    expect(u.queryByText('1 seçili')).toBeNull();
    const scroller = u.getByTestId('kk1-sorun-kaydirma');
    expect(scroller.props.horizontal).toBe(true);
    expect(flat(off).height).toBe(SOURCE_ROW_H);
  });

  it('§2 tavan dolunca seçili olmayan tuş kilitli, seçili olan bırakılabilir', () => {
    const { source } = fakeSource({ defectTypeIds: ['d1', 'x2', 'x3', 'x4', 'x5'] });
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.getByTestId('kk1-sorun-tus-d2').props.accessibilityState).toMatchObject({ disabled: true });
    expect(u.getByTestId('kk1-sorun-tus-d1').props.accessibilityState).toMatchObject({ disabled: false });
  });
});

describe('SourcePickers — Makine', () => {
  it('§3 yazısız kare ikon düğmesi kartı açar; kartta seçim setMachine çağırır', async () => {
    const { source, setMachine } = fakeSource({ machineId: 'm7', machineLabel: 'TEZGÂH 7' });
    const onBeforeOpen = jest.fn();
    const u = renderWithPaper(<SourcePickers source={source} onBeforeOpen={onBeforeOpen} />);
    const pane = u.getByTestId('kk1-kaynak-makine');
    expect(MACHINE_LIST_BTN_W).toBeGreaterThanOrEqual(60);
    expect(flat(pane).width).toBe(MACHINE_LIST_BTN_W);
    expect(flat(pane).height).toBe(MACHINE_LIST_BTN_W);
    expect(u.queryByText('Liste')).toBeNull();
    expect(u.queryByText('Makine')).toBeNull();
    expect(u.queryByText('Top hangi makineden çıktı?')).toBeNull();
    fireEvent.press(pane);
    await act(async () => {});
    expect(onBeforeOpen).toHaveBeenCalled();
    expect(await u.findByText('Top hangi makineden çıktı?')).toBeTruthy();
    expect(flat(u.getByTestId('kk1-makine-karo-m7')).backgroundColor).toBe(sourceTones.machine.solidBg);
    fireEvent.press(u.getByTestId('kk1-makine-karo-m40'));
    expect(setMachine).toHaveBeenCalledWith('m40');
  });

  it('§4 rulet oturunca ortadaki satır seçilir; "Makinesiz" satırı null verir', () => {
    const { source, setMachine } = fakeSource({ machineId: 'm7', machineLabel: 'TEZGÂH 7' });
    const u = renderWithPaper(<SourcePickers source={source} />);
    settle(u, 2); // [Makinesiz, TEZGÂH 7, TEZGÂH 40]
    expect(setMachine).toHaveBeenLastCalledWith('m40');
    settle(u, 0);
    expect(setMachine).toHaveBeenLastCalledWith(null);
  });

  it('§4b rulet yalnız makine adını yazar; parmak dolaşırken seçim değişmez', () => {
    const { source, setMachine } = fakeSource({ machineId: 'm7', machineLabel: 'TEZGÂH 7' });
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.getByText('TEZGÂH 7')).toBeTruthy();
    expect(u.getByText('Makinesiz')).toBeTruthy();
    const list = u.getByTestId('kk1-makine-rulet-liste');
    fireEvent(list, 'scrollBeginDrag');
    fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 2 * WHEEL_ROW_H } } });
    expect(setMachine).not.toHaveBeenCalled();
    expect(u.getByTestId('kk1-makine-rulet').props.accessibilityValue).toEqual({ text: 'TEZGÂH 40' });
  });

  it('§5 görünürlük kapalıysa hiçbir şey çizilmez', () => {
    const { source } = fakeSource();
    (source as { visibility: { machine: boolean; defect: boolean } }).visibility = { machine: false, defect: false };
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.queryByTestId('kk1-kaynak-makine')).toBeNull();
    expect(u.queryByTestId('kk1-kaynak-sorun')).toBeNull();
  });
});
