// BottomActionBar — tuşlar etiketiyle çizilir, dokunuş bildirilir, devre dışı tuş
// çağırmaz, 5'ten fazlası çizilmez.
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithPaper } from '../test/render';
import BottomActionBar, { BOTTOM_ACTION_MAX, type BottomAction } from './BottomActionBar';

const act = (key: string, over: Partial<BottomAction> = {}): BottomAction => ({
  key,
  icon: 'barcode-scan',
  label: key.toUpperCase(),
  onPress: jest.fn(),
  ...over,
});

describe('BottomActionBar', () => {
  it('etiketleri çizer ve dokunuşu bildirir', () => {
    const okut = act('okut', { label: 'Okut' });
    renderWithPaper(<BottomActionBar actions={[okut, act('gecmis', { label: 'Geçmiş' })]} />);
    expect(screen.getByText('Geçmiş')).toBeTruthy();
    fireEvent.press(screen.getByText('Okut'));
    expect(okut.onPress).toHaveBeenCalledTimes(1);
  });

  it('devre dışı tuş çağırmaz', () => {
    const t = act('yeni', { label: 'Yeni Çuval', disabled: true });
    renderWithPaper(<BottomActionBar actions={[t]} />);
    fireEvent.press(screen.getByText('Yeni Çuval'));
    expect(t.onPress).not.toHaveBeenCalled();
  });

  it('birincil tuş dolu zeminle çizilir, diğerleri çizilmez; birincil de devre dışı kalabilir', () => {
    const okut = act('okut', { label: 'Top Okut', primary: true });
    const sevk = act('sevk', { label: 'Sevk Et', disabled: true });
    renderWithPaper(<BottomActionBar actions={[okut, act('yeni'), sevk]} />);
    const bg = (id: string) => {
      const s = screen.getByTestId(id).props.style;
      return (Array.isArray(s) ? Object.assign({}, ...s.flat()) : s)?.backgroundColor;
    };
    expect(bg('bottom-action-okut')).toBeTruthy();
    expect(bg('bottom-action-yeni')).toBeUndefined();
    expect(screen.getByTestId('bottom-action-sevk').props.accessibilityState).toEqual({ disabled: true });
    fireEvent.press(screen.getByText('Sevk Et'));
    expect(sevk.onPress).not.toHaveBeenCalled();
  });

  it('etiket varsayılan tek satır; labelLines: 2 uzun sayılı etiketi iki satıra kırar', () => {
    renderWithPaper(
      <BottomActionBar actions={[act('yeni', { label: 'Yeni Çuval' }), act('sevk', { label: 'Hepsini Sevk Et (12)', labelLines: 2 })]} />,
    );
    expect(screen.getByText('Yeni Çuval').props.numberOfLines).toBe(1);
    expect(screen.getByText('Hepsini Sevk Et (12)').props.numberOfLines).toBe(2);
  });

  it('üst satır (above) tuşların üstünde çizilir; tuş yoksa yalnız o kalır', () => {
    const { rerender } = renderWithPaper(
      <BottomActionBar actions={[act('yeni', { label: 'Yeni Çuval' })]} above={<Text>Tetik ipucu</Text>} />,
    );
    expect(screen.getByText('Tetik ipucu')).toBeTruthy();
    expect(screen.getByText('Yeni Çuval')).toBeTruthy();
    rerender(<BottomActionBar actions={[]} above={<Text>Tetik ipucu</Text>} />);
    expect(screen.getByText('Tetik ipucu')).toBeTruthy();
    expect(screen.queryByTestId('bottom-action-yeni')).toBeNull();
  });

  it(`en çok ${BOTTOM_ACTION_MAX} tuş çizilir`, () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    renderWithPaper(<BottomActionBar actions={['a', 'b', 'c', 'd', 'e', 'f'].map((k) => act(k))} />);
    expect(screen.getByText('E')).toBeTruthy();
    expect(screen.queryByText('F')).toBeNull();
    warn.mockRestore();
  });
});
