// BEKÇİ — Çeki Listesi ve İçerik Dökümü KÂĞIDI (masaüstü `PickListPrintDialog` print-area ve
// `sackDump/dumpModel.ts` + `dumpHtml.ts` ikizi). Numara sunucudan geldiği gibi basılır; not ve iz
// ayrı opt-in; müşterideki ad yoksa hücre BOŞ (bizim adımız kopyalanmaz); HTML kaçışlı.
// Negatif sonda koşuldu: `contentCell` not kapısı (`o.withNotes &&`) silindi → "⭐ not opt-in" kırmızı;
// `nameCells` müşteri boşken bizim adı yazdı → "⭐ müşterideki ad yoksa boş" kırmızı.
import { buildPickListHtml, fmtM, pickListOptionCounts } from './pickListDoc';
import { buildSackDumpHtml } from './sackDumpHtml';
import { buildSackDumpModel, dumpTooLargeText, fromDumpRows, type SackDump } from './sackDumpModel';
import type { ContentDumpSack, PickListRow } from '../../../services/sackDocs.service';
import { palette } from '../../../theme';

const NOW = new Date(2026, 11, 1, 14, 5, 9);

const row = (over: Partial<PickListRow> = {}): PickListRow => ({
  id: 's1',
  sackNo: 'CV-001',
  seq: 1,
  weightKg: 31.45,
  notes: null,
  tags: [],
  customer: { id: 'c1', name: 'Metro' },
  shipment: null,
  rollCount: 3,
  swatchCount: 0,
  totalQty: 1356.85,
  contents: [{ itemName: 'Linen', colorName: 'Ekru', width: 330, qty: 1356.85, rollCount: 3 }],
  ...over,
});

describe('Çeki listesi kâğıdı', () => {
  const print = { manifestNo: 'CL-2612-0007', snapshot: [row(), row({ id: 's2', sackNo: 'CV-002', weightKg: null, rollCount: 1, totalQty: 40, notes: 'Kapı <yanı>', shipment: { id: 'sh', shipmentNo: 'SVK-9', status: 'PLANNED' }, tags: [{ id: 't', code: 'K', name: 'Kırmızı', hex: palette.red[600], isActive: true }] })] };

  it('CL numarası sunucudan geldiği gibi; üst bilgi + toplam masaüstüyle aynı', () => {
    const html = buildPickListHtml(print, { withNotes: false, withTags: false }, NOW);
    expect(html).toContain('Çeki Listesi No: <b>CL-2612-0007</b>');
    expect(html).toContain('Metro · 2 çuval · 4 top · 1396,9 m · 31,5 kg · Basım: 01.12.2026 14:05:09');
    expect(html).toContain('TOPLAM — 2 çuval</td><td class="num">4</td><td class="num">1396,9</td><td class="num">31,5</td>');
    expect(html).toContain('tartılmadı');
    expect(html).toContain('Planlı Sevkiyat · SVK-9');
    expect(html).toContain('Linen · Ekru · 330 cm — 1356,9 m (3)');
  });
  it('⭐ not opt-in: kapalıyken basılmaz, açıkken kaçışlı basılır; iz ayrı anahtar', () => {
    const off = buildPickListHtml(print, { withNotes: false, withTags: false }, NOW);
    expect(off).not.toContain('Not:');
    expect(off).not.toContain('İz:');
    const notes = buildPickListHtml(print, { withNotes: true, withTags: false }, NOW);
    expect(notes).toContain('Not: Kapı &lt;yanı&gt;');
    expect(notes).not.toContain('İz:');
    expect(buildPickListHtml(print, { withNotes: false, withTags: true }, NOW)).toContain('Kırmızı');
  });
  it('seçenek kutuları yalnız notlu/izli çuval varsa', () => {
    expect(pickListOptionCounts(print.snapshot)).toEqual({ notedCount: 1, taggedCount: 1 });
    expect(pickListOptionCounts([row()])).toEqual({ notedCount: 0, taggedCount: 0 });
  });
  it('fmtM: binlik grup yok, tek ondalık', () => {
    expect(fmtM(12345.67)).toBe('12345,7');
  });
});

const DOLU: SackDump = {
  sackNo: 'CV-01',
  customerName: 'Örnek & Konfeksiyon',
  branchName: 'İzmir',
  branchCode: 'IZM',
  weightKg: 31.4,
  notes: 'Kontrol <et>',
  shipmentNo: null,
  rolls: [
    { barcode: 'R1', itemName: 'Linen', colorName: 'Ekru', width: 330, qty: 112.35, qualityGrade: '1K', musteriItemName: 'BS-6650', musteriColorName: null, etiketAd: 'Linen · Ekru', etiketBasildi: true, etiketBayat: true },
    { barcode: null, itemName: 'Saten', colorName: null, width: null, qty: 40, qualityGrade: null, musteriItemName: null, musteriColorName: null, etiketBasildi: false },
  ],
  swatches: [],
};
const BOS: SackDump = { sackNo: 'CV-02', customerName: null, branchName: null, branchCode: null, weightKg: null, notes: null, shipmentNo: null, rolls: [], swatches: [] };

describe('İçerik dökümü modeli', () => {
  it('tek çuval: başlık, meta, top satırları ve toplam', () => {
    const m = buildSackDumpModel([DOLU], { nameMode: 'ikisi' }, NOW);
    expect(m.title).toBe('ÇUVAL İÇERİK DÖKÜMÜ — CV-01');
    expect(m.docMeta).toBe('1 çuval · 2 top · 152,35 m · Basım: 01.12.2026 14:05:09');
    expect(m.summary).toBeNull();
    const s = m.sacks[0]!;
    expect(s.meta).toEqual([['Müşteri', 'Örnek & Konfeksiyon'], ['Şube', 'İzmir'], ['İhracat Kodu', 'IZM'], ['Top', '2'], ['Metre', '152,35'], ['Kg', '31,4']]);
    expect(s.rolls!.columns.map((c) => c.label)).toEqual(['Barkod', 'Kumaş', 'Renk', 'Müşteri kumaş', 'Müşteri renk', 'Etikette', 'En', 'Metre', 'Kalite']);
    expect(s.rolls!.rows[0]).toEqual(['R1', 'Linen', 'Ekru', 'BS-6650', '', 'BAYAT — Linen · Ekru', 330, 112.35, '1K']);
    expect(s.rolls!.rows[1]).toEqual(['Açık Kumaş', 'Saten', 'Ham', '', '', 'basılmamış', '—', 40, '—']);
    expect(s.rolls!.foot![0]).toBe('TOPLAM (2 top)');
  });
  it('⭐ müşterideki ad yoksa boş — bizim adımız kopyalanmaz; "bizdeki" müşteri kolonlarını çizmez', () => {
    const m = buildSackDumpModel([DOLU], { nameMode: 'musterideki' }, NOW);
    expect(m.sacks[0]!.rolls!.rows[1]!.slice(0, 3)).toEqual(['Açık Kumaş', '', '']);
    const b = buildSackDumpModel([DOLU], { nameMode: 'bizdeki' }, NOW);
    expect(b.sacks[0]!.rolls!.columns.map((c) => c.key)).not.toContain('musteriItem');
  });
  it('çok çuval: özet + TOPLAM; tartılmamış çuval "tartılmadı"; boş çuval metni; not opt-in', () => {
    const m = buildSackDumpModel([DOLU, BOS], { scopeLabel: 'P-3' }, NOW);
    expect(m.title).toBe('ÇUVAL İÇERİK DÖKÜMÜ — Örnek & Konfeksiyon — P-3');
    expect(m.summary!.rows[1]).toEqual(['CV-02', 'Müşterisiz (genel stok)', '—', '—', 0, 0, 'tartılmadı', 0, '—']);
    expect(m.summary!.foot).toEqual(['TOPLAM (2 çuval)', null, null, null, 2, 152.35, 31.4, 0, null]);
    expect(m.sacks[0]!.note).toBeNull();
    expect(buildSackDumpModel([DOLU], { withNotes: true }, NOW).sacks[0]!.note).toBe('Kontrol <et>');
    const html = buildSackDumpHtml([DOLU, BOS], { withNotes: true }, NOW);
    expect(html).toContain('Çuval boş — top yok.');
    expect(html).toContain('Örnek &amp; Konfeksiyon');
    expect(html).toContain('Kontrol &lt;et&gt;');
  });
  it('content-dump yanıtı → döküm (etiket adı birleşir, kalite boşsa null)', () => {
    const api: ContentDumpSack = {
      id: 's', sackNo: 'CV-9', seq: null, weightKg: null, notes: null, customer: null, branch: null, shipment: { id: 'x', shipmentNo: 'SVK-1', status: 'DISPATCHED' }, rollCount: 1, totalQty: 5,
      rolls: [{ id: 'r', barcode: 'B', itemName: 'L', colorName: 'E', width: 1, qty: 5, qualityGrade: '', etiket: { itemName: 'L', colorName: 'E' }, labelDirty: false }],
      swatches: [],
    };
    const [d] = fromDumpRows([api]);
    expect(d).toMatchObject({ shipmentNo: 'SVK-1', rolls: [{ qualityGrade: null, etiketAd: 'L · E', etiketBasildi: true, etiketBayat: false, musteriItemName: null }] });
  });
  it('yazdırma tavanı 10000 satır', () => {
    expect(dumpTooLargeText(10000)).toBeNull();
    expect(dumpTooLargeText(10001)).toContain('10.001 satır');
  });
});
