// BEKÇİ — Çeki Listesi / İçerik Dökümü giriş noktaları ve kapsamı (masaüstü `SackBulkActions`,
// `SackEditorView`; parti dökümü kapsamı SUNUCUDA `packingGroupId`).
// Negatif sonda koşuldu: `dumpJobForLot` kapsamı `sackIds`e çevrildi → "⭐ parti dökümü" kırmızı;
// `lotDocItems` CLOSED kapısı silindi → "⭐ sevk edilmiş parti" kırmızı; `docLimitText` tavanı 2000 yapıldı → "⭐ 201" kırmızı.
import { bulkDocItems, docLimitText, dumpJobForLot, isPrintCancel, lotDocItems, pickJob, singleDocItem, SACK_DOC_MAX } from './sackDocs';

const sk = (id: string) => ({ id, sackNo: `CV-${id}` });

describe('seçim "İşlemler (n)" belge maddeleri', () => {
  it('çeki listesi + içerik dökümü, kapsam = seçili çuvallar', () => {
    const items = bulkDocItems([sk('a'), sk('b')]);
    expect(items.map((i) => i.label)).toEqual(['Çeki listesi (2)', 'İçerik dökümü (2)']);
    expect(items[0]!.job).toEqual({ kind: 'pick', sackIds: ['a', 'b'], title: 'Çeki Listesi — 2 çuval' });
    expect(items[1]!.job).toEqual({ kind: 'dump', scope: { sackIds: ['a', 'b'] }, title: 'İçerik Dökümü — 2 çuval' });
  });
  it('seçim boşsa madde yok', () => {
    expect(bulkDocItems([])).toEqual([]);
  });
});

describe('parti ⋮ belge maddeleri', () => {
  const lot = { id: 'g1', name: 'P-3', code: 'PRT-2612-0004', status: 'OPEN' };
  it('⭐ parti dökümü kapsamı SUNUCUDA (packingGroupId), kâğıt adı + kodu yazar', () => {
    expect(dumpJobForLot(lot)).toEqual({ kind: 'dump', scope: { packingGroupId: 'g1' }, title: 'Parti Dökümü — P-3 (PRT-2612-0004)', scopeLabel: 'P-3 (PRT-2612-0004)' });
  });
  it('çeki listesi partinin depo çuvallarıyla', () => {
    const items = lotDocItems({ lotMode: true, lot, sackIds: ['a', 'b', 'c'] });
    expect(items.map((i) => i.key)).toEqual(['doc-dump', 'doc-pick']);
    expect(items[1]!.job).toEqual(pickJob(['a', 'b', 'c']));
  });
  it('⭐ sevk edilmiş parti / boş parti / parti modu kapalı / havuz: madde yok', () => {
    expect(lotDocItems({ lotMode: true, lot: { ...lot, status: 'CLOSED' }, sackIds: ['a'] })).toEqual([]);
    expect(lotDocItems({ lotMode: true, lot, sackIds: [] })).toEqual([]);
    expect(lotDocItems({ lotMode: false, lot, sackIds: ['a'] })).toEqual([]);
    expect(lotDocItems({ lotMode: true, lot: null, sackIds: ['a'] })).toEqual([]);
  });
});

describe('tek çuval ⋮ ve tavan', () => {
  it('tek çuval → içerik dökümü, başlıkta çuval no', () => {
    expect(singleDocItem(sk('x')).job).toEqual({ kind: 'dump', scope: { sackIds: ['x'] }, title: 'İçerik Dökümü — CV-x' });
  });
  it('⭐ 201 çuval → istek atılmadan tavan metni; 200 serbest; parti kapsamını sunucu sayar', () => {
    const ids = Array.from({ length: SACK_DOC_MAX + 1 }, (_, i) => String(i));
    expect(docLimitText(pickJob(ids))).toBe('Bir belgede en fazla 200 çuval olabilir (seçili 201).');
    expect(docLimitText(pickJob(ids.slice(0, 200)))).toBeNull();
    expect(docLimitText(dumpJobForLot({ id: 'g', name: 'P-1' }))).toBeNull();
  });
  it('yazdırma iptali hata sayılmaz', () => {
    expect(isPrintCancel(new Error('Printing did not complete'))).toBe(true);
    expect(isPrintCancel(new Error('Ağ hatası'))).toBe(false);
  });
});
