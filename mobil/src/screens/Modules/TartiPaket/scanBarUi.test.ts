import { barActionsFor, lotHintsFor, SCAN_ACTION_KEY } from './scanBarUi';

const ACTIONS = [
  { key: SCAN_ACTION_KEY, label: 'Top Okut' },
  { key: 'yeni-cuval', label: 'Yeni Çuval' },
  { key: 'sevk', label: 'Sevk Et' },
];

describe('barActionsFor — donanım modunda Okut tuşu menüden çıkar', () => {
  it('donanım modu: okut yok, kalan sıra aynı', () => {
    expect(barActionsFor(ACTIONS, true).map((a) => a.key)).toEqual(['yeni-cuval', 'sevk']);
  });
  it('kamera modu: menü bugünküyle aynı', () => {
    expect(barActionsFor(ACTIONS, false)).toEqual(ACTIONS);
  });
  it('cari ekranı: tek tuş okut → donanım modunda menü boş', () => {
    expect(barActionsFor([{ key: SCAN_ACTION_KEY }], true)).toEqual([]);
  });
});

describe('lotHintsFor', () => {
  it('kamera modu: bugünkü ipucu, tetik ipucu yok', () => {
    expect(lotHintsFor({ shipHint: null, activeLabel: 'CV1', hardware: false })).toEqual({
      hint: { text: 'Okutma → CV1', tone: 'info' },
      scanHint: null,
    });
    expect(lotHintsFor({ shipHint: 'Tartısız çuval var', activeLabel: 'CV1', hardware: false }).hint).toEqual({
      text: 'Tartısız çuval var',
      tone: 'warn',
    });
  });
  it('donanım modu: aktif çuval tetik ipucunda', () => {
    expect(lotHintsFor({ shipHint: null, activeLabel: 'CV1', hardware: true })).toEqual({
      hint: null,
      scanHint: 'Tuşla okut → CV1',
    });
  });
  it('donanım modu, aktif çuval yok', () => {
    expect(lotHintsFor({ shipHint: null, activeLabel: null, hardware: true }).scanHint).toBe('Tuşla okut — ilk çuval açılır');
  });
  it('donanım modu: sevk engeli uyarısı kaybolmaz', () => {
    expect(lotHintsFor({ shipHint: 'Tartısız çuval var', activeLabel: 'CV1', hardware: true })).toEqual({
      hint: { text: 'Tartısız çuval var', tone: 'warn' },
      scanHint: 'Tuşla okut → CV1',
    });
  });
});
