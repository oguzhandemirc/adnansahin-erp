// BEKÇİ — KK1 "Makine" + "Sorun" TEK kompakt satırı (2026-11-30 son düzen):
//   §1 Sorun türleri doğrudan aç/kapa TUŞU (modal/başlık/yardımcı yazı yok), çoklu seçim;
//      seçili = dolu kırmızı (sourceTones.defect), değil = açık zemin + kırmızı çerçeve;
//      tuşlar tek satırlık YATAY kaydırıcıda.
//   §1b Kalan genişliğe TAM üç tuş, tür sayısından bağımsız; ok YOK; > 3 türde parmakla yatay kaydırma (iç içe kaydırma açık).
//   §2 Tavan (5) dolunca seçili olmayan tuşlar kilitli.
//   §3 Makine: ayrı liste düğmesi YOK; rulete DOKUNUNCA seçim kartı açılır; kartta seçim setMachine'e gider.
//   §3b Rulet KAYDIRILINCA kart açılmaz, seçim değişir.
//   §4 Makine: rulet oturunca ortadaki satırın kimliği setMachine'e gider; "Makinesiz" → null.
//   §5 Görünürlük kapalıysa hiçbir şey çizilmez.
import React from 'react';
import { act, fireEvent, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import SourcePickers, { SOURCE_ROW_H, VISIBLE_DEFECTS, defectTileWidth } from './SourcePickers';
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

  it('§1b kalan genişliğe tam üç tuş; 4 türde de AYNI genişlik, ok yok, parmakla kaydırılır', () => {
    expect(VISIBLE_DEFECTS).toBe(3);
    // (468 − 2×8) / 3 = 150 — tür sayısından bağımsız (ok şeridi düşülmez).
    expect(defectTileWidth(468)).toBe(150);
    expect(defectTileWidth(0)).toBeUndefined();
    const layout = (u: ReturnType<typeof renderWithPaper>) =>
      fireEvent(u.getByTestId('kk1-kaynak-sorun'), 'layout', { nativeEvent: { layout: { width: 468, height: 64 } } });

    const three = fakeSource();
    const u3 = renderWithPaper(<SourcePickers source={three.source} />);
    layout(u3);
    expect(u3.getByTestId('kk1-sorun-kaydirma').props.scrollEnabled).toBe(false);
    const w3 = flat(u3.getByTestId('kk1-sorun-tus-d1')).width;
    expect(w3).toBe(150);
    u3.unmount();

    const four = fakeSource();
    (four.source as { defects: { id: string; name: string }[] }).defects = [
      ...four.source.defects,
      { id: 'd4', name: 'Kenar bozukluğu' },
    ];
    const u4 = renderWithPaper(<SourcePickers source={four.source} />);
    layout(u4);
    const scroller = u4.getByTestId('kk1-sorun-kaydirma');
    expect(scroller.props.scrollEnabled).toBe(true);
    // Dikey sayfa kaydırıcısının içinde yatay hareket yutulmasın.
    expect(scroller.props.nestedScrollEnabled).toBe(true);
    for (const id of ['d1', 'd2', 'd3', 'd4']) {
      expect(flat(u4.getByTestId(`kk1-sorun-tus-${id}`)).width).toBe(w3);
    }
    expect(u4.queryByTestId('kk1-sorun-devami')).toBeNull();
    expect(u4.UNSAFE_root.findAll((n: { props: { source?: unknown } }) => n.props.source === 'chevron-right')).toHaveLength(0);
  });

  it('§2 tavan dolunca seçili olmayan tuş kilitli, seçili olan bırakılabilir', () => {
    const { source } = fakeSource({ defectTypeIds: ['d1', 'x2', 'x3', 'x4', 'x5'] });
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.getByTestId('kk1-sorun-tus-d2').props.accessibilityState).toMatchObject({ disabled: true });
    expect(u.getByTestId('kk1-sorun-tus-d1').props.accessibilityState).toMatchObject({ disabled: false });
  });
});

describe('SourcePickers — Makine', () => {
  it('§3 liste düğmesi yok; rulete dokununca kart açılır; kartta seçim setMachine çağırır', async () => {
    const { source, setMachine } = fakeSource({ machineId: 'm7', machineLabel: 'TEZGÂH 7' });
    const onBeforeOpen = jest.fn();
    const u = renderWithPaper(<SourcePickers source={source} onBeforeOpen={onBeforeOpen} />);
    expect(u.queryByTestId('kk1-kaynak-makine')).toBeNull();
    expect(u.queryByText('Liste')).toBeNull();
    expect(u.queryByText('Top hangi makineden çıktı?')).toBeNull();
    const wheel = u.getByTestId('kk1-makine-rulet');
    expect(flat(wheel).backgroundColor).toBe(sourceTones.machine.solidBg);
    expect(flat(wheel).height).toBe(SOURCE_ROW_H);
    expect(wheel.props.accessibilityLabel).toBe('Makine');
    // userEvent: gerçek dokunuş zinciri (fireEvent.press üst bileşenin onPress prop'una yürür → bağ kopsa da geçerdi).
    await userEvent.setup().press(u.getByTestId('kk1-makine-rulet-satir-m7'));
    await act(async () => {});
    expect(onBeforeOpen).toHaveBeenCalled();
    expect(await u.findByText('Top hangi makineden çıktı?')).toBeTruthy();
    expect(setMachine).not.toHaveBeenCalled();
    expect(flat(u.getByTestId('kk1-makine-karo-m7')).backgroundColor).toBe(sourceTones.machine.solidBg);
    fireEvent.press(u.getByTestId('kk1-makine-karo-m40'));
    expect(setMachine).toHaveBeenCalledWith('m40');
  });

  it('§3b rulet kaydırılınca kart açılmaz, seçim değişir', async () => {
    const { source, setMachine } = fakeSource({ machineId: 'm7', machineLabel: 'TEZGÂH 7' });
    const onBeforeOpen = jest.fn();
    const u = renderWithPaper(<SourcePickers source={source} onBeforeOpen={onBeforeOpen} />);
    const list = u.getByTestId('kk1-makine-rulet-liste');
    fireEvent(list, 'scrollBeginDrag');
    fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 2 * WHEEL_ROW_H } } });
    settle(u, 2);
    await act(async () => {});
    expect(setMachine).toHaveBeenLastCalledWith('m40');
    expect(onBeforeOpen).not.toHaveBeenCalled();
    expect(u.queryByText('Top hangi makineden çıktı?')).toBeNull();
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
    expect(u.queryByTestId('kk1-makine-rulet')).toBeNull();
    expect(u.queryByTestId('kk1-kaynak-sorun')).toBeNull();
  });
});
