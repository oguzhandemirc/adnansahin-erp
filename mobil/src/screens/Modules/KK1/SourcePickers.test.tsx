// BEKÇİ — KK1 "Makine" + "Sorun" düğmeleri: iki durum (seçilmemiş davet eden ↔ seçilmiş dolu),
// iki ayrı renk kimliği (makine mavi, sorun amber), etiket kelimeleri sürüm notuyla uyumlu
// ("Makine", "Sorun"), seçili karo dolu ve işaretli.
import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import SourcePickers from './SourcePickers';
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

const bg = (el: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(el.props.style as never) as { backgroundColor?: string } | undefined)?.backgroundColor;

describe('SourcePickers — Makine + Sorun düğmeleri', () => {
  it('seçilmemiş: davet eden etiketler, açık zemin, iki ayrı renk', () => {
    const { source } = fakeSource();
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.getByText('Makine seç')).toBeTruthy();
    expect(u.getByText('Sorun işaretle')).toBeTruthy();
    const m = u.getByTestId('kk1-kaynak-makine');
    const d = u.getByTestId('kk1-kaynak-sorun');
    expect(m.props.accessibilityState).toMatchObject({ selected: false });
    expect(d.props.accessibilityState).toMatchObject({ selected: false });
    expect(bg(m)).toBe(sourceTones.machine.softBg);
    expect(bg(d)).toBe(sourceTones.defect.softBg);
    expect(sourceTones.machine.softBg).not.toBe(sourceTones.defect.softBg);
  });

  it('seçilmiş: "Makine: <ad>" ve "Sorun: <n>" + sorun adları, dolu zemin', () => {
    const { source } = fakeSource({ machineId: 'm40', machineLabel: 'TEZGÂH 40', defectTypeIds: ['d1', 'd2'] });
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.getByText('Makine: TEZGÂH 40')).toBeTruthy();
    expect(u.getByText('Sorun: 2')).toBeTruthy();
    expect(u.getByText('Delik, Leke')).toBeTruthy();
    const m = u.getByTestId('kk1-kaynak-makine');
    const d = u.getByTestId('kk1-kaynak-sorun');
    expect(m.props.accessibilityState).toMatchObject({ selected: true });
    expect(d.props.accessibilityState).toMatchObject({ selected: true });
    expect(bg(m)).toBe(sourceTones.machine.solidBg);
    expect(bg(d)).toBe(sourceTones.defect.solidBg);
  });

  it('makine kartı: seçili karo dolu (makine rengi), dokunuş setMachine çağırır', async () => {
    const { source, setMachine } = fakeSource({ machineId: 'm7', machineLabel: 'TEZGÂH 7' });
    const onBeforeOpen = jest.fn();
    const u = renderWithPaper(<SourcePickers source={source} onBeforeOpen={onBeforeOpen} />);
    fireEvent.press(u.getByTestId('kk1-kaynak-makine'));
    await act(async () => {});
    expect(onBeforeOpen).toHaveBeenCalled();
    expect(await u.findByText('Top hangi makineden çıktı?')).toBeTruthy();
    const selectedTile = u.getByTestId('kk1-makine-karo-m7');
    expect(bg(selectedTile)).toBe(sourceTones.machine.solidBg);
    fireEvent.press(u.getByText('TEZGÂH 40'));
    expect(setMachine).toHaveBeenCalledWith('m40');
  });

  it('sorun kartı: seçili karo sorun renginde dolu, dokunuş listeyi değiştirir', async () => {
    const { source, setDefects } = fakeSource({ defectTypeIds: ['d1'] });
    const u = renderWithPaper(<SourcePickers source={source} />);
    fireEvent.press(u.getByTestId('kk1-kaynak-sorun'));
    await act(async () => {});
    expect(await u.findByText('Topun sorunu')).toBeTruthy();
    const on = u.getByTestId('kk1-sorun-karo-d1');
    expect(bg(on)).toBe(sourceTones.defect.solidBg);
    fireEvent.press(u.getByText('Leke'));
    expect(setDefects).toHaveBeenCalledWith(['d1', 'd2']);
  });

  it('görünürlük kapalıysa hiçbir şey çizilmez', () => {
    const { source } = fakeSource();
    (source as { visibility: { machine: boolean; defect: boolean } }).visibility = { machine: false, defect: false };
    const u = renderWithPaper(<SourcePickers source={source} />);
    expect(u.queryByTestId('kk1-kaynak-makine')).toBeNull();
    expect(u.queryByTestId('kk1-kaynak-sorun')).toBeNull();
  });
});
