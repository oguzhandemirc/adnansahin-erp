// BEKÇİ — Ham Giriş tablet "son kayıtlar" TEK BLOKLU kartı (2026-11-30):
//   §1 Hiçbir bilgi kaybolmaz: desen · renk, metraj, en, ağırlık, kalite, barkod, tarih-saat,
//      kullanıcı, istasyon kartta çizilir.
//   §2 Alt satır sırası barkod → saat → kullanıcı → istasyon (sondan kısalır; barkod kesilmez).
//   §3 Sil → onScrap(roll), Yazdır → onPrint(roll).
//   §4 İzin/durum koşulları aynı: onScrap yoksa ya da top hurdaysa Sil YOK; barkodsuz topta Yazdır YOK.
//   §5 Düğmeler küçülmez: içerik yüksekliği 46 dp (eski kartın ölçüsü), kart tek blok.
import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { userEvent } from '@testing-library/react-native';
import dayjs from 'dayjs';
import RecentRollRow, { RECENT_ACTION_H, recentRowMeta } from './RecentRollRow';
import { renderWithPaper } from '../../../test/render';
import type { Roll } from '../../../types/models';

const CREATED = '2026-11-30T02:02:00.000Z';

function roll(over: Partial<Roll> = {}): Roll {
  return {
    id: 'r1',
    barcode: 'T301126H0001',
    itemId: 'i1',
    initialQty: 1250.5,
    currentQty: 1250.5,
    weightKg: 31.5,
    width: 180,
    qualityGrade: '1.KALITE',
    status: 'IN_STOCK',
    item: { id: 'i1', code: 'SUET', name: 'SUET' },
    color: { id: 'c1', name: 'LACİVERT' } as Roll['color'],
    createdBy: { id: 'u1', username: 'ahmet', fullName: 'Ahmet Yılmaz' },
    entryStation: { id: 's1', code: 'KK1', name: 'KK1 — Ham Mal Girişi' },
    createdAt: CREATED,
    ...over,
  } as Roll;
}

describe('RecentRollRow', () => {
  it('§1 bütün bilgileri çizer', () => {
    const r = roll();
    const ui = renderWithPaper(<RecentRollRow roll={r} onPrint={jest.fn()} onScrap={jest.fn()} />);
    const at = dayjs(CREATED).format('DD.MM HH:mm');
    expect(ui.getByText('SUET · LACİVERT')).toBeTruthy();
    expect(ui.getByText('1250.5 mt')).toBeTruthy();
    expect(ui.getByText('180 cm')).toBeTruthy();
    expect(ui.getByText('31.5 kg')).toBeTruthy();
    expect(ui.getByText('1.KALITE')).toBeTruthy();
    expect(ui.getByText('T301126H0001')).toBeTruthy();
    expect(ui.getByText(`T301126H0001 · ${at} · `)).toBeTruthy();
    expect(ui.getByText('Ahmet Yılmaz')).toBeTruthy();
    expect(ui.getByText(' · KK1 — Ham Mal Girişi')).toBeTruthy();
  });

  it('§1b en/ağırlık/istasyon yoksa o parçalar çizilmez, gerisi durur', () => {
    const r = roll({ width: null, weightKg: null, entryStation: null, color: null });
    const ui = renderWithPaper(<RecentRollRow roll={r} onPrint={jest.fn()} />);
    expect(ui.getByText('SUET')).toBeTruthy();
    expect(ui.queryByText(/ cm$/)).toBeNull();
    expect(ui.queryByText(/ kg$/)).toBeNull();
    expect(ui.queryByText(/Ham Mal Girişi/)).toBeNull();
    expect(ui.getByText(`T301126H0001 · ${dayjs(CREATED).format('DD.MM HH:mm')} · `)).toBeTruthy();
    expect(ui.getByText('Ahmet Yılmaz')).toBeTruthy();
  });

  it('§2 barkod+saat kısalmaz; önce kullanıcı, sonra istasyon kısalır', () => {
    const m = recentRowMeta(roll());
    expect(m).toEqual({
      barcode: 'T301126H0001',
      at: dayjs(CREATED).format('DD.MM HH:mm'),
      operator: 'Ahmet Yılmaz',
      station: 'KK1 — Ham Mal Girişi',
    });
    const ui = renderWithPaper(<RecentRollRow roll={roll()} onPrint={jest.fn()} />);
    const shrink = (t: string) => StyleSheet.flatten(ui.getByText(t).props.style).flexShrink ?? 0;
    expect(shrink(`T301126H0001 · ${m.at} · `)).toBe(0);
    expect(shrink('Ahmet Yılmaz')).toBeGreaterThan(shrink(' · KK1 — Ham Mal Girişi'));
    expect(shrink(' · KK1 — Ham Mal Girişi')).toBeGreaterThan(0);
  });

  it('§3 Sil ve Yazdır doğru topla çağırır', async () => {
    const r = roll();
    const onPrint = jest.fn();
    const onScrap = jest.fn();
    const ui = renderWithPaper(<RecentRollRow roll={r} onPrint={onPrint} onScrap={onScrap} />);
    const user = userEvent.setup();
    await user.press(ui.getByText('Sil'));
    expect(onScrap).toHaveBeenCalledWith(r);
    expect(onPrint).not.toHaveBeenCalled();
    await user.press(ui.getByText('Yazdır'));
    expect(onPrint).toHaveBeenCalledWith(r);
  });

  it('§4 izin/durum koşulları', () => {
    const noPerm = renderWithPaper(<RecentRollRow roll={roll()} onPrint={jest.fn()} />);
    expect(noPerm.queryByText('Sil')).toBeNull();
    expect(noPerm.getByText('Yazdır')).toBeTruthy();
    noPerm.unmount();

    const scrapped = renderWithPaper(
      <RecentRollRow roll={roll({ status: 'SCRAP' } as Partial<Roll>)} onPrint={jest.fn()} onScrap={jest.fn()} />,
    );
    expect(scrapped.queryByText('Sil')).toBeNull();
    scrapped.unmount();

    const noBarcode = renderWithPaper(
      <RecentRollRow roll={roll({ barcode: null })} onPrint={jest.fn()} onScrap={jest.fn()} />,
    );
    expect(noBarcode.queryByText('Yazdır')).toBeNull();
    expect(noBarcode.getByText('Sil')).toBeTruthy();
    expect(noBarcode.getByText('—')).toBeTruthy();
  });

});

describe('RecentRollRow ölçü', () => {
  it('§5 düğme içerik yüksekliği 46 dp — küçülmez', () => {
    expect(RECENT_ACTION_H).toBeGreaterThanOrEqual(46);
    const ui = renderWithPaper(<RecentRollRow roll={roll()} onPrint={jest.fn()} onScrap={jest.fn()} />);
    for (const id of ['kk1-son-kayit-sil', 'kk1-son-kayit-yazdir']) {
      const found = ui.UNSAFE_root.findAll(
        (n: { type: unknown; props: { testID?: string } }) => typeof n.type !== 'string' && n.props.testID === id,
      );
      expect(found.length).toBeGreaterThan(0);
    }
    const contents = ui.UNSAFE_root.findAll(
      (n: { type: unknown; props: { style?: unknown } }) =>
        typeof n.type === 'string' && (StyleSheet.flatten(n.props.style as ViewStyle) as ViewStyle | undefined)?.height === RECENT_ACTION_H,
    );
    expect(contents.length).toBeGreaterThanOrEqual(2);
  });
});
