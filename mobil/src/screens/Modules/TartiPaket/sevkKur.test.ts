// BEKÇİ — tablet Sevkiyat Kur (Dilim 2): parti görünümü kararı, parti toplamı, hazır çuval,
// "Sevk Et" açılma koşulu ve `POST /shipping/shipments` gövdesi (`orderIds` / `orderless`).
// Negatif sonda: `buildCreateShipmentBody` siparişsizken `orderless` anahtarını düşürdü →
// "⭐ siparişsiz" kırmızı; `isLotView` boş parametrede true döndü → "⭐ parametresiz" kırmızı.
import {
  buildCreateShipmentBody,
  createGate,
  isLotView,
  lotSubtitle,
  lotTotals,
  lotTotalsText,
  mismatchSummary,
  notedSacks,
  openSackGroupId,
  orderRowText,
  orderSectionTitle,
  parseManualSackCount,
  previewOrderIds,
  previewWarnTone,
  readySacks,
  resolveBranch,
  returnTarget,
  sacksOfLot,
  toggleId,
  unweighedWarning,
} from './sevkKur';

const sack = (over: Partial<{ rollCount: number; swatchCount: number; totalQty: number; weightKg: number | null; notes: string | null; branch: { id: string; name: string } | null }> = {}) => ({
  rollCount: 0,
  swatchCount: 0,
  totalQty: 0,
  weightKg: null as number | null,
  notes: null as string | null,
  branch: null as { id: string; name: string } | null,
  ...over,
});

describe('parti görünümü kararı', () => {
  it('⭐ parametresiz giriş bugünkü görünümde kalır', () => {
    expect(isLotView(undefined)).toBe(false);
    expect(isLotView(null)).toBe(false);
    expect(isLotView('')).toBe(false);
  });
  it('parti ya da havuz parametresi sade görünümü açar', () => {
    expect(isLotView('none')).toBe(true);
    expect(isLotView('g1')).toBe(true);
  });
  it('alt başlık: havuz, kodlu parti, kodu adıyla aynı parti, bilinmeyen parti', () => {
    const groups = [{ id: 'g1', name: 'P-3', code: 'PRT-2611-0007' }, { id: 'g2', name: 'PRT-1', code: 'PRT-1' }];
    expect(lotSubtitle('none', groups)).toBe('Partisiz çuvallar');
    expect(lotSubtitle('g1', groups)).toBe('P-3 · PRT-2611-0007');
    expect(lotSubtitle('g2', groups)).toBe('PRT-1');
    expect(lotSubtitle('gx', groups)).toBe('Sevk partisi');
  });
});

describe('parti kümesi', () => {
  const s = [{ id: 'a', packingGroupId: 'g1' }, { id: 'b', packingGroupId: null }, { id: 'c' }, { id: 'd', packingGroupId: 'g2' }];
  it('⭐ parti sabit: yalnız o partinin çuvalları (bayrak/liste bağımsız)', () => {
    expect(sacksOfLot(s, 'g1').map((x) => x.id)).toEqual(['a']);
    expect(sacksOfLot(s, 'gx')).toEqual([]);
  });
  it('havuz: partisizler (eski backend alanı göndermezse partisiz sayılır)', () => {
    expect(sacksOfLot(s, 'none').map((x) => x.id)).toEqual(['b', 'c']);
  });
});

describe('Yeni Çuval partisi', () => {
  it('⭐ parti görünümünde gerçek parti → çuval o partide doğar', () => {
    expect(openSackGroupId({ lotView: true, lotMode: true, packingGroupId: 'g1' })).toBe('g1');
  });
  it('havuz, parametresiz görünüm ya da parti modu kapalı → partisiz', () => {
    expect(openSackGroupId({ lotView: true, lotMode: true, packingGroupId: 'none' })).toBeUndefined();
    expect(openSackGroupId({ lotView: false, lotMode: true, packingGroupId: undefined })).toBeUndefined();
    expect(openSackGroupId({ lotView: true, lotMode: false, packingGroupId: 'g1' })).toBeUndefined();
  });
});

describe('parti toplamı ve hazır çuval', () => {
  const sacks = [
    sack({ rollCount: 3, totalQty: 112.5, weightKg: 12.25 }),
    sack({ rollCount: 0 }),
    sack({ swatchCount: 2 }),
    sack({ rollCount: 5, totalQty: 75, weightKg: 20 }),
  ];
  it('⭐ toplam yalnız verilen kümenin (seçili partinin) toplamıdır — metraj dahil', () => {
    expect(lotTotals(sacks)).toEqual({ sackCount: 4, rollCount: 8, swatchCount: 2, totalQty: 187.5, totalKg: 32.3 });
    expect(lotTotalsText(lotTotals(sacks))).toBe('4 çuval · 8 top · 2 kartela · 187,5 m · 32,3 kg');
  });
  it('hiç tartı yoksa "tartılmadı"', () => {
    expect(lotTotalsText(lotTotals([sack({ rollCount: 1, totalQty: 40 })]))).toBe('1 çuval · 1 top · 40 m · tartılmadı');
  });
  it('⭐ hazır çuval = topu ya da kartelası olan', () => {
    expect(readySacks(sacks)).toHaveLength(3);
  });
});

describe('Sevk Et açılma koşulu', () => {
  const ok = { customerId: 'c1', sackCount: 2, branchConflict: false, destination: 'DOMESTIC' as const, destinationLoading: false, pending: false, created: false };
  it('⭐ müşteri + çuval + çakışma yok + yön belli → açık', () => {
    expect(createGate(ok)).toEqual({ enabled: true, reason: null });
  });
  it.each([
    [{ customerId: null }, 'Müşteri yok'],
    [{ branchConflict: true }, 'farklı şubelere'],
    [{ sackCount: 0 }, 'dolu çuval yok'],
    [{ destination: null }, 'Sevk yönünü seçin'],
    [{ destination: null, destinationLoading: true }, 'okunuyor'],
    [{ pending: true }, 'İşleniyor'],
    [{ created: true }, 'kuruldu'],
  ])('kapalı: %j', (over, why) => {
    const r = createGate({ ...ok, ...over });
    expect(r.enabled).toBe(false);
    expect(r.reason).toContain(why);
  });
});

describe('POST /shipping/shipments gövdesi', () => {
  const base = { sackIds: ['k1', 'k2'], customerId: 'c1', branchId: null, destination: 'EXPORT' as const, chosen: false, clientToken: 't1' };
  it('⭐ sipariş seçilmedi → orderless:true kendiliğinden, orderIds YOK (anahtar kalktı 2026-12-02)', () => {
    const b = buildCreateShipmentBody({ ...base, orderIds: new Set() });
    expect(b).toEqual({ sackIds: ['k1', 'k2'], customerId: 'c1', destination: 'EXPORT', clientToken: 't1', orderless: true });
    expect(buildCreateShipmentBody({ ...base, orderIds: [] }).orderless).toBe(true);
  });
  it('⭐ siparişli → orderIds gider, orderless anahtarı gitmez', () => {
    const b = buildCreateShipmentBody({ ...base, orderIds: new Set(['o1', 'o2']) });
    expect(b.orderIds).toEqual(['o1', 'o2']);
    expect('orderless' in b).toBe(false);
  });
  it('ilk yön seçimi açıksa destinationChosen + şube gider', () => {
    const b = buildCreateShipmentBody({ ...base, branchId: 'b1', chosen: true, orderIds: [] });
    expect(b.destinationChosen).toBe(true);
    expect(b.branchId).toBe('b1');
  });
  it('önizleme sipariş kümesi sıralı (boş = siparişsiz)', () => {
    expect(previewOrderIds(new Set())).toEqual([]);
    expect(previewOrderIds(new Set(['b', 'a']))).toEqual(['a', 'b']);
  });
  it('çoklu seçim aç/kapa', () => {
    const s = toggleId(new Set(['a']), 'b');
    expect([...s]).toEqual(['a', 'b']);
    expect([...toggleId(s, 'a')]).toEqual(['b']);
  });
});

describe('sipariş satırı ve başlık', () => {
  const line = (name: string, color: string | null, openQty: number | string) => ({ item: { name }, color: color ? { name: color } : null, openQty });
  it('iki satır: kalem + açık metre / kumaş · renk +n · termin', () => {
    const t = orderRowText({ order: { deadline: '2026-12-05T09:00:00.000Z' }, lines: [line('Keten', 'Ekru', 200), line('Saten', null, '49.4')] });
    expect(t.meta).toBe('2 kalem · 249 m açık');
    expect(t.detail).toBe('Keten · Ekru +1 · termin 05.12.2026');
  });
  it('negatif açık metraj toplama girmez; termin yoksa yazılmaz', () => {
    const t = orderRowText({ order: { deadline: null }, lines: [line('Keten', null, -5)] });
    expect(t).toEqual({ meta: '1 kalem · 0 m açık', detail: 'Keten' });
  });
  it('başlık seçim özeti — seçim yoksa siparişsiz gideceğini söyler', () => {
    expect(orderSectionTitle(0)).toBe('Sipariş (seçilmezse siparişsiz gider)');
    expect(orderSectionTitle(2)).toBe('Sipariş · 2 seçili');
  });
});

describe('çuval adedi beyanı', () => {
  it('boş = beyan yok; 1–9999 geçerli; diğerleri geçersiz', () => {
    expect(parseManualSackCount('  ')).toEqual({ value: null, invalid: false });
    expect(parseManualSackCount('12')).toEqual({ value: 12, invalid: false });
    expect(parseManualSackCount('0').invalid).toBe(true);
    expect(parseManualSackCount('10000').invalid).toBe(true);
    expect(parseManualSackCount('3,5').invalid).toBe(true);
  });
});

describe('uyarılar', () => {
  it('tartısız: yalnız yurtdışı ya da tartı-zorunlu ayarında', () => {
    const s = [sack({ weightKg: null }), sack({ weightKg: 4 })];
    expect(unweighedWarning({ destination: 'DOMESTIC', weighRequired: false, sacks: s })).toBeNull();
    expect(unweighedWarning({ destination: 'EXPORT', weighRequired: false, sacks: s })).toContain('1 çuval tartılmadı — yurtdışı');
    expect(unweighedWarning({ destination: 'DOMESTIC', weighRequired: true, sacks: s })).toContain('bu kurulumda');
  });
  it('notlu çuvallar', () => {
    expect(notedSacks([sack({ notes: 'koyma' }), sack({ notes: '  ' }), sack()])).toHaveLength(1);
  });
  it('uyuşmazlık özeti yalnız warning sinyallerinden', () => {
    const r = mismatchSummary({
      s1: [
        { kind: 'OTHER_CUSTOMER', severity: 'warning', rollId: 'r1aaaaaaaaa', barcode: null, message: 'başka cari' },
        { kind: 'SECOND_QUALITY', severity: 'info', rollId: 'r2', barcode: 'B2', message: 'bilgi' },
      ],
      s2: [{ kind: 'SECOND_QUALITY', severity: 'info', rollId: 'r3', barcode: 'B3', message: 'bilgi' }],
    });
    expect(r?.title).toBe('1 çuvalda 1 top uygun olmayabilir');
    expect(r?.lines).toEqual([{ key: 's1-r1aaaaaaaaa-OTHER_CUSTOMER', barcode: 'r1aaaaaa', message: 'başka cari' }]);
    expect(mismatchSummary({ s2: [] })).toBeNull();
  });
  it('mükerrer uyarısı kırmızı', () => {
    expect(previewWarnTone('MÜKERRER sevk')).toBe('danger');
    expect(previewWarnTone('Siparişe yazılmadı')).toBe('warning');
  });
});

describe('şube ve dönüş', () => {
  it('şube çuvaldan kilitlenir; iki şube çakışmadır', () => {
    const b1 = { id: 'b1', name: 'Merkez' };
    expect(resolveBranch([sack({ branch: b1 }), sack()], null)).toEqual({ branchId: 'b1', branchName: 'Merkez', conflict: false });
    expect(resolveBranch([sack(), sack()], 'bx')).toEqual({ branchId: 'bx', branchName: null, conflict: false });
    expect(resolveBranch([sack({ branch: b1 }), sack({ branch: { id: 'b2', name: 'X' } })], null).conflict).toBe(true);
  });
  it('başarıda parti adımına; yığında yoksa iki adım geri', () => {
    expect(returnTarget(['ModuleSelect', 'TartiPaket', 'SevkParti', 'Paketleme', 'SevkKur'])).toEqual({ kind: 'lots' });
    expect(returnTarget(['ModuleSelect', 'TartiPaket', 'Paketleme', 'SevkKur'])).toEqual({ kind: 'pop', count: 2 });
  });
});
