import {
  CUSTOMERLESS,
  EMPTY_FILTERS,
  UNTAGGED,
  activeFilterCount,
  buildSackSearchQuery,
  filterChips,
  parseWidth,
  removeChip,
  sackRowTarget,
  sackRowWhere,
  sackTotalText,
  type SackFilters,
} from './sackSearch';

const base = { filters: EMPTY_FILTERS, customerId: null, search: '', sort: 'new' as const, limit: 50 };

describe('buildSackSearchQuery — masaüstü FilterBar parametre adları', () => {
  it('⭐ boş süzgeç: yalnız sıralama + limit; kapsam gönderilmez (sunucu varsayılanı POOL+PLANNED)', () => {
    const q = buildSackSearchQuery(base);
    expect(q.toString()).toBe('sortBy=createdAt&sortOrder=desc&limit=50');
  });
  // Negatif sonda koşuldu: `filter[${k}]` yerine çıplak `k` yazılınca bu test kırmızı (sunucu BARE_FILTER_PARAM 400 verirdi).
  it('⭐ dolu süzgeç: filter[...] sarmalı, çoklu seçim virgüllü, aralık widthMin/Max, tarih çıplak', () => {
    const from = new Date('2026-11-01T00:00:00.000Z');
    const to = new Date('2026-11-30T23:59:59.999Z');
    const f: SackFilters = {
      ...EMPTY_FILTERS,
      scope: 'DISPATCHED',
      items: [{ id: 'i1', label: 'Penye' }, { id: 'i2', label: 'Ribana' }],
      colors: [{ id: 'c1', label: 'Siyah' }],
      grades: [{ id: '2.KALITE', label: '2. Kalite' }],
      tags: [{ id: UNTAGGED, label: 'İzsiz' }],
      widthMin: 180,
      widthMax: null,
      weighed: 'false',
      empty: 'false',
      hasNote: 'true',
      date: { field: 'weighedAt', from, to },
    };
    const q = buildSackSearchQuery({ ...base, filters: f, customerId: CUSTOMERLESS, search: '  CV-12 ', sort: 'kg-asc', cursor: 'abc' });
    expect(Object.fromEntries(q.entries())).toEqual({
      'filter[scope]': 'DISPATCHED',
      'filter[customerId]': 'none',
      'filter[itemId]': 'i1,i2',
      'filter[colorId]': 'c1',
      'filter[qualityGrade]': '2.KALITE',
      'filter[tagId]': 'none',
      'filter[widthMin]': '180',
      'filter[weighed]': 'false',
      'filter[empty]': 'false',
      'filter[hasNote]': 'true',
      dateField: 'weighedAt',
      dateFrom: from.toISOString(),
      dateTo: to.toISOString(),
      search: 'CV-12',
      sortBy: 'weightKg',
      sortOrder: 'asc',
      limit: '50',
      cursor: 'abc',
    });
  });
});

describe('süzgeç çipleri — her çip tek dokunuşla kalkar', () => {
  const f: SackFilters = {
    ...EMPTY_FILTERS,
    scope: 'ALL',
    colors: [{ id: 'c1', label: 'Siyah' }, { id: 'c2', label: 'Beyaz' }],
    widthMin: 150,
    widthMax: 190,
    weighed: 'true',
  };
  it('⭐ çoklu seçimde her değer ayrı çip; sayı = çip sayısı', () => {
    expect(filterChips(f).map((c) => c.label)).toEqual(['Tümü', 'Renk: Siyah', 'Renk: Beyaz', 'En 150–190 cm', 'Tartıldı']);
    expect(activeFilterCount(f)).toBe(5);
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
  });
  // Negatif sonda koşuldu: removeChip çoklu dalında filtre yerine `[]` döndürülünce ikinci renk de düştü → kırmızı.
  it('⭐ çip kaldırma yalnız o değeri düşürür', () => {
    const r = removeChip(f, 'colors:c1');
    expect(r.colors).toEqual([{ id: 'c2', label: 'Beyaz' }]);
    expect(removeChip(f, 'width')).toMatchObject({ widthMin: null, widthMax: null });
    expect(removeChip(f, 'scope').scope).toBeNull();
    expect(removeChip(f, 'weighed').weighed).toBeNull();
  });
  it('tek uçlu en aralığı', () => {
    expect(filterChips({ ...EMPTY_FILTERS, widthMax: 160 })[0]?.label).toBe('En ≤ 160 cm');
  });
  it('en kutusu: boş/geçersiz/negatif = filtre yok, virgül ondalık', () => {
    expect(parseWidth('')).toBeNull();
    expect(parseWidth('abc')).toBeNull();
    expect(parseWidth('-3')).toBeNull();
    expect(parseWidth('182,5')).toBe(182.5);
  });
});

describe('satır → hedef', () => {
  const row = { id: 's1', sackNo: 'CV-1', customer: { id: 'k1', name: 'Metro' }, packingGroup: null, shipment: null };
  it('⭐ depodaki carili çuval → carisi + partisi (partisiz = havuz) Paketleme', () => {
    expect(sackRowTarget(row)).toEqual({ kind: 'packing', params: { customerId: 'k1', packingGroupId: 'none' } });
    expect(sackRowTarget({ ...row, packingGroup: { id: 'p1', name: 'P-1' } })).toEqual({
      kind: 'packing',
      params: { customerId: 'k1', packingGroupId: 'p1' },
    });
  });
  it('sevkiyattaki çuval → sevkiyat detayı (Paketleme değil)', () => {
    expect(sackRowTarget({ ...row, shipment: { id: 'sh1', shipmentNo: 'SVK-9' } })).toEqual({ kind: 'shipment', shipmentId: 'sh1', shipmentNo: 'SVK-9' });
  });
  it('müşterisiz depo çuvalı → cari atama', () => {
    expect(sackRowTarget({ ...row, customer: null })).toEqual({ kind: 'customerless', sackId: 's1', sackNo: 'CV-1' });
  });
  it('ikinci satır: cari · parti/sevkiyat', () => {
    expect(sackRowWhere({ ...row, packingGroup: { id: 'p1', name: 'P-1' } })).toBe('Metro · P-1');
    expect(sackRowWhere({ ...row, customer: null })).toBe('Müşterisiz');
    expect(sackRowWhere({ ...row, shipment: { id: 'sh1', shipmentNo: 'SVK-9' } })).toBe('Metro · SVK-9');
  });
});

describe('toplam satırı — yalnız sunucunun adedi', () => {
  // Negatif sonda koşuldu: `q.set('withTotal', ...)` satırı silinince bu test kırmızı.
  it('⭐ ilk sayfa withTotal=true ister, sonraki sayfa istemez', () => {
    expect(buildSackSearchQuery({ ...base, withTotal: true }).get('withTotal')).toBe('true');
    expect(buildSackSearchQuery({ ...base, cursor: 'c1' }).get('withTotal')).toBeNull();
  });
  it('adet varsa "N çuval"; gelmediyse satır yok (metraj/kg uydurulmaz)', () => {
    expect(sackTotalText(1234)).toBe('1.234 çuval');
    expect(sackTotalText(0)).toBe('0 çuval');
    expect(sackTotalText(undefined)).toBeNull();
  });
});
