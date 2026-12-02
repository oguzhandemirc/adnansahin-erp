// BEKÇİ — arama kutusu köşesi (2026-12-02 kullanıcı kararı): kartlar/satırlarla aynı yarıçap,
// Paper MD3 varsayılanı (4 dp) değil; `outlineStyle` çerçeveye (odakta da) gerçekten iner.
// Negatif sonda koşuldu: `searchOutlineStyle` `{ borderRadius: 4 }` yapılınca "⭐ kartlarla aynı" kırmızı.
import React from 'react';
import { StyleSheet } from 'react-native';
import { TextInput } from 'react-native-paper';
import { screen } from '@testing-library/react-native';
import { renderWithPaper } from '../test/render';
import { radius } from '../theme';
import { searchOutlineStyle } from './searchField';

describe('searchOutlineStyle', () => {
  it('⭐ kartlarla aynı köşe (radius.md), MD3 varsayılanından yuvarlak', () => {
    expect(searchOutlineStyle.borderRadius).toBe(radius.md);
    expect(searchOutlineStyle.borderRadius).toBeGreaterThan(4);
  });
  it('outlined TextInput çerçevesine uygulanır', () => {
    renderWithPaper(<TextInput mode="outlined" dense outlineStyle={searchOutlineStyle} placeholder="Ara" />);
    const outline = screen.getByTestId('text-input-outline');
    expect(StyleSheet.flatten(outline.props.style).borderRadius).toBe(radius.md);
  });
});
