import {
  POOL_LOT,
  CUSTOMERLESS_ENTRY_TITLE,
  customerlessEntryMeta,
  withoutCustomerless,
  gateQueryParams,
  gateWarning,
  gateTarget,
  lotNoteLine,
  lotRowMeta,
  lotRowParams,
  lotStepDecision,
  lotTitle,
  poolRowMeta,
  resolveEntryScan,
  sortLotsNewestFirst,
  type EntryScanDeps,
} from './sevkGiris';
import type { SackScanRow } from '../../../services/packing.service';

describe('parti / havuz satırı alt yazısı (masaüstü PackingLotListView sütunları)', () => {
  // Öğle saati: hangi saat diliminde koşarsa koşsun gün kaymaz.
  const iso = new Date(2026, 10, 28, 12, 0).toISOString();
  it('⭐ parti: çuval · top · metraj · kg · tarih', () => {
    expect(lotRowMeta({ sackCount: 3, rollCount: 12, totalQty: 450.25, weightKg: 65.64, createdAt: iso })).toBe('3 çuval · 12 top · 450,3 m · 65,6 kg · 28.11');
  });
  it('tartı ve tarih yoksa yazılmaz', () => {
    expect(lotRowMeta({ sackCount: 0, rollCount: 0, totalQty: 0, weightKg: null })).toBe('0 çuval · 0 top · 0 m');
  });
  it('parti notu tek satır, boşsa yok', () => {
    expect(lotNoteLine({ note: '  Acil\n  önce bu  ' })).toBe('Acil önce bu');
    expect(lotNoteLine({ note: '   ' })).toBeNull();
    expect(lotNoteLine({ note: null })).toBeNull();
  });
  it('kompakt havuz satırı: yalnız çuval · top (metraj/kg yok)', () => {
    expect(poolRowMeta({ sackCount: 2, rollCount: 7 })).toBe('2 çuval · 7 top');
    expect(poolRowMeta({ sackCount: 0, rollCount: 0 })).toBe('0 çuval · 0 top');
  });
});

// Negatif sonda koşuldu: `customerlessEntryMeta` kova yokken null döndürdü → "⭐ kova yok" kırmızı;
// `withoutCustomerless` süzmedi → "⭐ çift satır" kırmızı; `toCustomer` eski hatayı döndürdü → "⭐ müşterisiz çuval" kırmızı.
// Başlığa "(genel stok)" geri eklendi → "başlık kısa" kırmızı (2026-12-02).
describe('sabit "Müşterisiz çuvallar" girişi', () => {
  it('⭐ kova yok (hiç müşterisiz çuval yok) → giriş yine var, "çuval yok"', () => {
    expect(customerlessEntryMeta([{ customerId: 'c1', sackCount: 3, rollCount: 9 }])).toBe('çuval yok');
    expect(customerlessEntryMeta([])).toBe('çuval yok');
    expect(customerlessEntryMeta([{ customerId: null, sackCount: 0, rollCount: 0 }])).toBe('çuval yok');
  });
  it('başlık kısa (tek satırlık kompakt girişe sığar; "(genel stok)" eki yok)', () => {
    expect(CUSTOMERLESS_ENTRY_TITLE).toBe('Müşterisiz çuvallar');
  });
  it('kova varsa sayısıyla', () => {
    expect(customerlessEntryMeta([{ customerId: null, sackCount: 2, rollCount: 7 }])).toBe('2 çuval · 7 top');
  });
  it('sayı henüz yok (yükleniyor / hata) → null (ekran "…" basar, giriş yine dokunulur)', () => {
    expect(customerlessEntryMeta(undefined)).toBeNull();
  });
  it('⭐ çift satır olmaz: sunucunun kovası listeden çıkar', () => {
    expect(withoutCustomerless([{ customerId: null }, { customerId: 'c1' }])).toEqual([{ customerId: 'c1' }]);
  });
});

describe('gateTarget — cari satırına dokunuş', () => {
  it('müşterisiz kova → customerless', () => {
    expect(gateTarget({ customerId: null, name: 'Müşterisiz (genel stok)' }, true)).toEqual({ kind: 'customerless' });
  });
  it('parti modu AÇIK → parti adımı (cari adıyla)', () => {
    expect(gateTarget({ customerId: 'c1', name: 'Metro' }, true)).toEqual({ kind: 'lots', customerId: 'c1', customerName: 'Metro' });
  });
  it('parti modu KAPALI → adım atlanır, doğrudan Paketleme ve parti parametresi YOK (bugünkü davranış)', () => {
    const t = gateTarget({ customerId: 'c1', name: 'Metro' }, false);
    expect(t).toEqual({ kind: 'packing', params: { customerId: 'c1' } });
    expect(t.kind === 'packing' && 'packingGroupId' in t.params).toBe(false);
  });
});

describe('lotRowParams / lotTitle / sortLotsNewestFirst', () => {
  it('havuz satırı → packingGroupId "none"; parti satırı → parti id', () => {
    expect(lotRowParams('c1', POOL_LOT)).toEqual({ customerId: 'c1', packingGroupId: 'none' });
    expect(lotRowParams('c1', 'g7')).toEqual({ customerId: 'c1', packingGroupId: 'g7' });
  });
  it('kod addan farklıysa yanında yazılır', () => {
    expect(lotTitle({ name: 'P-3', code: 'PRT-2611-0007' })).toBe('P-3 · PRT-2611-0007');
    expect(lotTitle({ name: 'P-3' })).toBe('P-3');
    expect(lotTitle({ name: 'PRT-1', code: 'PRT-1' })).toBe('PRT-1');
  });
  it('en yeni üstte, tarihsiz sona; girdi değişmez', () => {
    const lots = [
      { id: 'a', createdAt: '2026-11-01T10:00:00Z' },
      { id: 'b' },
      { id: 'c', createdAt: '2026-11-20T10:00:00Z' },
    ];
    expect(sortLotsNewestFirst(lots).map((l) => l.id)).toEqual(['c', 'a', 'b']);
    expect(lots.map((l) => l.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('resolveEntryScan — okut → cariye atla', () => {
  const sack = (o: Partial<SackScanRow> & { id: string; sackNo: string }): SackScanRow => ({
    customer: { id: 'c1', name: 'Metro' },
    packingGroup: null,
    ...o,
  });
  const deps = (over: Partial<EntryScanDeps> = {}): EntryScanDeps => ({
    findPoolSacks: jest.fn(async () => []),
    locateRoll: jest.fn(async () => ({ sack: null, shipment: null })),
    isSackKind: (c) => c.startsWith('CV-'),
    ...over,
  });

  it('depodaki çuval kodu → o carinin Paketleme’si, çuvalın partisi ön seçili', async () => {
    const d = deps({
      findPoolSacks: jest.fn(async () => [
        sack({ id: 's2', sackNo: 'CV-0012' }),
        sack({ id: 's1', sackNo: 'CV-001', packingGroup: { id: 'g1', name: 'P-1' } }),
      ]),
    });
    const r = await resolveEntryScan('  cv-001 ', d);
    expect(r).toEqual({
      kind: 'customer',
      customerName: 'Metro',
      sackNo: 'CV-001',
      params: { customerId: 'c1', packingGroupId: 'g1' },
    });
    expect(d.locateRoll).not.toHaveBeenCalled();
  });

  it('partisiz çuval → havuz ön seçili', async () => {
    const d = deps({ findPoolSacks: jest.fn(async () => [sack({ id: 's1', sackNo: 'A-17' })]) });
    const r = await resolveEntryScan('A-17', d);
    expect(r.kind === 'customer' && r.params.packingGroupId).toBe('none');
  });

  it('⭐ müşterisiz çuval → müşterisiz çuval ekranı (hata DEĞİL)', async () => {
    const d = deps({ findPoolSacks: jest.fn(async () => [sack({ id: 's1', sackNo: 'CV-9', customer: null })]) });
    expect(await resolveEntryScan('CV-9', d)).toEqual({ kind: 'customerless', sackId: 's1', sackNo: 'CV-9' });
  });

  it('müşterisiz çuvaldaki top okutulunca da çuval ekranı açılır', async () => {
    const d = deps({
      isSackKind: () => false,
      findPoolSacks: jest.fn(async (c: string) => (c === 'CV-9' ? [sack({ id: 's1', sackNo: 'CV-9', customer: null })] : [])),
      locateRoll: jest.fn(async () => ({ sack: { id: 's1', sackNo: 'CV-9' }, shipment: null })),
    });
    expect(await resolveEntryScan('T-77', d)).toEqual({ kind: 'customerless', sackId: 's1', sackNo: 'CV-9' });
  });

  it('çuval biçimli ama depoda yok → "Çuval depoda değil", top araması YAPILMAZ', async () => {
    const d = deps();
    const r = await resolveEntryScan('CV-404', d);
    expect(r).toMatchObject({ kind: 'error', title: 'Çuval depoda değil' });
    expect(d.locateRoll).not.toHaveBeenCalled();
  });

  it('top barkodu → topun çuvalı → carisi', async () => {
    const find = jest.fn(async (code: string) => (code === 'CV-5' ? [sack({ id: 's5', sackNo: 'CV-5' })] : []));
    const d = deps({
      findPoolSacks: find,
      locateRoll: jest.fn(async () => ({ sack: { id: 's5', sackNo: 'CV-5' }, shipment: null })),
    });
    const r = await resolveEntryScan('T123', d);
    expect(r).toMatchObject({ kind: 'customer', params: { customerId: 'c1', packingGroupId: 'none' } });
    expect(find).toHaveBeenLastCalledWith('CV-5');
  });

  it('top çuvalda değil / sevkiyatta / bulunamadı → Türkçe hata', async () => {
    expect(await resolveEntryScan('T1', deps())).toMatchObject({ kind: 'error', title: 'Top çuvalda değil' });
    expect(
      await resolveEntryScan('T1', deps({ locateRoll: jest.fn(async () => ({ sack: { id: 's', sackNo: 'CV-1' }, shipment: { shipmentNo: 'SVK-1' } })) })),
    ).toMatchObject({ kind: 'error', title: 'Top sevkiyatta' });
    expect(
      await resolveEntryScan('T1', deps({ locateRoll: jest.fn(async () => { throw new Error('Bu barkodla top bulunamadı'); }) })),
    ).toEqual({ kind: 'error', title: 'Kod tanınmadı', message: 'Bu barkodla top bulunamadı' });
  });

  it('boş okutma → sunucuya gidilmez', async () => {
    const d = deps();
    expect((await resolveEntryScan('   ', d)).kind).toBe('error');
    expect(d.findPoolSacks).not.toHaveBeenCalled();
  });
});

describe('cari kapısı sorgusu + uyarı şeridi (masaüstü SackEntryGate)', () => {
  // Kullanıcı kararı 2026-12-02: tüm cariler, süzgeç/sıralama tuşu yok, TEK sıra alfabetik (sunucuda
  // `sortBy=name&sortOrder=asc`). Negatif sonda koşuldu: `gateQueryParams` `withSacksOnly: true` ekleyince
  // "⭐ tüm cariler" kırmızı; `sortBy` kaldırılınca (sunucu varsayılanı çuvalı-üstte) yine kırmızı.
  it('⭐ tüm cariler, alfabetik (A→Z) sıra sunucudan; withSacksOnly GÖNDERİLMEZ', () => {
    const p = gateQueryParams('', undefined, 50);
    expect(p).toEqual({ search: undefined, sortBy: 'name', sortOrder: 'asc', cursor: undefined, limit: 50 });
    expect(p).not.toHaveProperty('withSacksOnly');
  });
  it('arama terimi ve cursor sunucuya gider (sıra aramada da alfabetik)', () => {
    expect(gateQueryParams('ali', 'c2', 50)).toEqual({ search: 'ali', sortBy: 'name', sortOrder: 'asc', cursor: 'c2', limit: 50 });
  });
  it('müşterisiz giriş sayısı: "N çuval · N top"', () => {
    expect(customerlessEntryMeta([{ customerId: null, sackCount: 2, rollCount: 9 }])).toBe('2 çuval · 9 top');
  });
  it('uyarı şeridi: ilk sayfanın warnings[0]i; yoksa/boşsa null', () => {
    expect(gateWarning([{ warnings: ['Kapsam daraltıldı'] }, { warnings: ['ikinci'] }])).toBe('Kapsam daraltıldı');
    expect(gateWarning([{}])).toBeNull();
    expect(gateWarning([{ warnings: ['  '] }])).toBeNull();
    expect(gateWarning(undefined)).toBeNull();
  });
});

// Negatif sonda: `lotStepDecision` tazelenen boş önbellekte `skip` dedi → "⭐ önbellekteki boş
// liste tazelenirken" kırmızı; parti varken atladı → "⭐ açık parti varsa" kırmızı.
describe('parti adımı atlama (açık parti yoksa doğrudan havuz)', () => {
  it('açık parti yoksa ve liste tazeyse atlanır', () => {
    expect(lotStepDecision({ lots: [], isFetching: false, isError: false })).toBe('skip');
  });
  it('⭐ açık parti varsa ara ekran (tazelenirken de)', () => {
    expect(lotStepDecision({ lots: [{}], isFetching: false, isError: false })).toBe('show');
    expect(lotStepDecision({ lots: [{}], isFetching: true, isError: false })).toBe('show');
  });
  it('⭐ önbellekteki boş liste tazelenirken bekler (ekran bir an görünüp kaybolmaz)', () => {
    expect(lotStepDecision({ lots: [], isFetching: true, isError: false })).toBe('wait');
    expect(lotStepDecision({ lots: undefined, isFetching: true, isError: false })).toBe('wait');
  });
  it('hata → ara ekran (hata orada yazar, sessiz atlama yok)', () => {
    expect(lotStepDecision({ lots: undefined, isFetching: false, isError: true })).toBe('show');
  });
});
