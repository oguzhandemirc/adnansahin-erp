import { rollLineParts } from './rollLine';

const roll = {
  barcode: 'T241126F0142',
  width: 330,
  currentQty: 40,
  item: { code: 'PK', name: 'PIRILTI KREP' },
  color: { code: '55', name: '55-BEYAZ', hex: null },
};

describe('rollLineParts — ne olduğu + uzunluk + en önde, kod ikinci satırda', () => {
  it('tam satır', () => {
    const p = rollLineParts(roll);
    expect(`${p.title} · ${p.measure}`).toBe('PIRILTI KREP · 55-BEYAZ · 40m · 330cm');
    expect(p.code).toBe('T241126F0142');
  });
  it('en yoksa yalnız uzunluk', () => {
    expect(rollLineParts({ ...roll, width: null }).measure).toBe('40m');
  });
  it('ondalıklar Türkçe biçimde', () => {
    expect(rollLineParts({ ...roll, currentQty: 40.25, width: 152.5 }).measure).toBe('40,25m · 152,5cm');
  });
  it('kalite 2. satırda kodun yanında; 1. satır değişmez', () => {
    const p = rollLineParts(roll, 'A1');
    expect(p.second).toBe('T241126F0142 · A1');
    expect(`${p.title} · ${p.measure}`).toBe('PIRILTI KREP · 55-BEYAZ · 40m · 330cm');
    expect(rollLineParts(roll).second).toBe('T241126F0142');
    expect(rollLineParts(roll, '  ').second).toBe('T241126F0142');
  });
  it('rengi ve kodu olmayan top', () => {
    const p = rollLineParts({ ...roll, color: null, barcode: null });
    expect(p.title).toBe('PIRILTI KREP');
    expect(p.code).toBe('—');
  });
});
