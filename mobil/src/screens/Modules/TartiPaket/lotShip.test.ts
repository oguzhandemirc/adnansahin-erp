// BEKÇİ — tablet parti görünümü çuval seçimi + kısmi sevk (masaüstü `SackBulkActions` /
// `PackingLotHeader` ikizi) ve çuval satırı metni.
// Negatif sonda: `lotShipPlan` seçimde boş çuvalı `sackIds`e koydu → "⭐ boş çuval" kırmızı;
// seçim varken partinin tamamını gönderdi → "⭐ yalnız seçili" kırmızı.
import {
  canShipSingle,
  fmtMeters,
  lotShipPlan,
  pruneSelection,
  sackRowMetaLead,
  sackRowMetaText,
  selectAllIds,
  lotStripLines,
  STRIP_PRIMARY_MAX,
} from './lotShip';

const sk = (id: string, rollCount: number, swatchCount = 0) => ({ id, rollCount, swatchCount, weightKg: null });
const sacks = [sk('a', 3), sk('b', 0), sk('c', 0, 2), sk('d', 5), sk('e', 0)];

describe('sevk tuşu — seçimsiz', () => {
  it('"Hepsini Sevk Et (N)" = partinin tüm dolu çuvalları (bugünkü davranış)', () => {
    const p = lotShipPlan(sacks, new Set());
    expect(p).toEqual({ mode: 'all', label: 'Hepsini Sevk Et (3)', disabled: false, hint: null, sackIds: ['a', 'c', 'd'] });
  });
  it('dolu çuval yoksa pasif + neden', () => {
    const p = lotShipPlan([sk('b', 0)], new Set());
    expect(p.disabled).toBe(true);
    expect(p.label).toBe('Sevk Et');
    expect(p.hint).toBe('Dolu çuval yok — sevk için çuvala top okutun.');
    expect(p.sackIds).toEqual([]);
  });
});

describe('sevk tuşu — seçimli', () => {
  it('⭐ yalnız seçili: "Sevk Et (n)" ve küme yalnız seçili dolu çuvallar', () => {
    const p = lotShipPlan(sacks, new Set(['a', 'd']));
    expect(p).toEqual({ mode: 'selected', label: 'Sevk Et (2)', disabled: false, hint: null, sackIds: ['a', 'd'] });
  });
  it('⭐ boş çuval seçilebilir ama sevke girmez; kaç tanesinin girmediği ipucunda', () => {
    const p = lotShipPlan(sacks, new Set(['a', 'b', 'e']));
    expect(p.label).toBe('Sevk Et (1)');
    expect(p.sackIds).toEqual(['a']);
    expect(p.hint).toBe('2 boş çuval sevke girmez.');
  });
  it('yalnız boş çuval seçiliyse pasif (partinin tamamına DÜŞMEZ)', () => {
    const p = lotShipPlan(sacks, new Set(['b']));
    expect(p.mode).toBe('selected');
    expect(p.disabled).toBe(true);
    expect(p.sackIds).toEqual([]);
    expect(p.hint).toBe('Boş çuval sevk edilemez — önce içine top okutun.');
  });
  it('listede olmayan id seçimi yok sayılır (sevk edilmiş çuval)', () => {
    expect(lotShipPlan(sacks, new Set(['zz'])).mode).toBe('all');
  });
});

describe('seçim yardımcıları', () => {
  it('pruneSelection: artık listede olmayanları düşürür', () => {
    expect([...pruneSelection(new Set(['a', 'x', 'd']), sacks)]).toEqual(['a', 'd']);
  });
  it('selectAllIds: görünen bütün çuvallar', () => {
    expect(selectAllIds(sacks).size).toBe(5);
  });
  it('tek çuval sevki yalnız dolu çuvalda', () => {
    expect(canShipSingle(sk('a', 1))).toBe(true);
    expect(canShipSingle(sk('c', 0, 1))).toBe(true);
    expect(canShipSingle(sk('b', 0))).toBe(false);
  });
});

describe('özet şeridi — iki sabit satır (liste kaymaz, sayılar kırpılmaz)', () => {
  const t = { sackCount: 53, rollCount: 290, swatchCount: 0, totalQty: 10356.1, totalKg: 3264.4 };
  it('seçimsiz: parti toplamı tek satırda, kg dahil', () => {
    expect(lotStripLines(t, null)).toEqual({ primary: '53 çuval · 290 top · 10.356,1 m · 3.264,4 kg', secondary: null });
  });
  it('⭐ seçim varken AYNI satır seçimin toplamına döner', () => {
    const l = lotStripLines(t, { sackCount: 3, totalQty: 612.4, totalKg: 172 });
    expect(l).toEqual({ primary: '3 seçili · 612,4 m · 172 kg', secondary: null });
  });
  it('kartela 2. satıra düşer; tartısız "tartılmadı"', () => {
    const l = lotStripLines({ ...t, swatchCount: 4, totalKg: null }, null);
    expect(l.primary).toBe('53 çuval · 290 top · 10.356,1 m · tartılmadı');
    expect(l.secondary).toBe('4 kartela');
  });
  it('⭐ dar ekran: en uzun gerçekçi metin tavanın altında', () => {
    const uzun = lotStripLines({ sackCount: 999, rollCount: 9999, swatchCount: 99, totalQty: 99999.9, totalKg: 9999.9 }, null);
    expect(uzun.primary).toBe('999 çuval · 9999 top · 99.999,9 m · 9.999,9 kg');
    expect(uzun.primary.length).toBeLessThanOrEqual(STRIP_PRIMARY_MAX);
    const sel = lotStripLines(t, { sackCount: 999, totalQty: 99999.9, totalKg: 9999.9 });
    expect(sel.primary.length).toBeLessThanOrEqual(STRIP_PRIMARY_MAX);
  });
});

describe('çuval satırı metni', () => {
  it('⭐ "5 top · 187,5 m · 65,6 kg"', () => {
    expect(sackRowMetaText({ rollCount: 5, swatchCount: 0, totalQty: 187.5, weightKg: 65.6 })).toBe('5 top · 187,5 m · 65,6 kg');
  });
  it('kartela + tartısız', () => {
    expect(sackRowMetaText({ rollCount: 2, swatchCount: 1, totalQty: 80, weightKg: null })).toBe('2 top · 1 kartela · 80 m · tartılmadı');
  });
  it('topsuz çuvalda metraj yazılmaz', () => {
    expect(sackRowMetaLead({ rollCount: 0, swatchCount: 2, totalQty: 0, weightKg: null })).toBe('0 top · 2 kartela');
  });
  it('metraj en çok 1 ondalık, binlik ayraçlı', () => {
    expect(fmtMeters(1234.56)).toBe('1.234,6 m');
  });
});
