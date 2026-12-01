// BEKÇİ — ⋮ sheet'i (çuval + parti + seçim "İşlemler") içeriğe göre BÜZÜLMEZ (saha 2026-12-01):
// kısa başlıkta ("MS-2025") maddeler "Çuv alları" diye kırılıyordu. Genişlik pencereden gelir.
// Ayrıca ModuleSheet alt satırı `subtitleLines={0}` ile kesilmez ("Partiye Al / Transfer" açıklaması).
// Negatif sonda (2026-12-01, bir kezlik): `sackActionsSheetWidth` gövdesi `Math.min(windowWidth, 240)`
// yazıldı → 411 vakası ❌ (240); `numberOfLines={subtitleLines > 0 ? …}` → `numberOfLines={2}` yazıldı →
// "sınırsız" vakası ❌. İkisi de geri alındı.
import React from 'react';
import { Text } from 'react-native';
import { screen } from '@testing-library/react-native';
import { renderWithPaper } from '../../../test/render';
import ModuleSheet from '../../../components/ModuleSheet';
import SackActionsSheet, { sackActionsSheetWidth } from './SackActionsSheet';

describe('sackActionsSheetWidth', () => {
  it.each([
    [411, 378], // PM68 el terminali dikey: %92
    [360, 328], // dar telefon: ekran − 32
    [1280, 520], // yatay tablet: tavan
  ])('%d dp → %d dp', (w, beklenen) => {
    expect(sackActionsSheetWidth(w)).toBe(beklenen);
  });
});

describe('SackActionsSheet', () => {
  it('pasif madde çizilir, dokunulmaz ve nedeni yazar', () => {
    const onPress = jest.fn();
    renderWithPaper(
      <SackActionsSheet
        target={{ id: 'x', label: 'MS-2025' }}
        actions={[{ key: 'split', icon: 'call-split', label: 'Seçilenlerden Yeni Çuval', hint: 'Tüm toplar seçili', disabled: true, onPress }]}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByText('Seçilenlerden Yeni Çuval')).toBeTruthy();
    expect(screen.getByText('Tüm toplar seçili')).toBeTruthy();
    expect(screen.getByTestId('sack-action-split').props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe('ModuleSheet subtitleLines', () => {
  const uzun = 'Başka bir partiden geliyorsa eski numarası o partide boşluk olarak kalır (geri verilmez).';
  it('varsayılan 2 satır (kısa bağlam satırı)', () => {
    renderWithPaper(
      <ModuleSheet visible title="T" subtitle={uzun} onDismiss={() => {}} footer={<Text>f</Text>}>
        <Text>g</Text>
      </ModuleSheet>,
    );
    expect(screen.getByTestId('module-sheet-subtitle').props.numberOfLines).toBe(2);
  });
  it('0 = sınırsız: açıklama/uyarı kesilmez', () => {
    renderWithPaper(
      <ModuleSheet visible title="T" subtitle={uzun} subtitleLines={0} onDismiss={() => {}} footer={<Text>f</Text>}>
        <Text>g</Text>
      </ModuleSheet>,
    );
    expect(screen.getByTestId('module-sheet-subtitle').props.numberOfLines).toBeUndefined();
  });
});
