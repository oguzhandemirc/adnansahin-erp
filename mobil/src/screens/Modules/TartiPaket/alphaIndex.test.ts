import {
  ALPHA_STRIP_MAX,
  alphaSections,
  alphaStripMode,
  initialLetter,
  letterAtOffset,
  jumpOffset,
  rowOffset,
  stripLayout,
  wantsFullList,
} from './alphaIndex';

// Negatif sondalar koşuldu (2026-12-02), her biri yalnız adı geçen testi kırdı:
// `initialLetter` upperTr yerine `toUpperCase()` → "I / İ ayrımı"; `alphaSections` sıralamasız →
// "alfabe sırası"; `letterAtOffset` kenetlemesiz → "sınır dışı y"; `alphaStripMode` 500 tavanı
// kaldırıldı → "500 üstü"; `wantsFullList` tavansız → "tavanda durur"; `jumpOffset` paysız → "atlama … pay bırakır".

describe('rowOffset + jumpOffset', () => {
  const g = { pad: 12, stride: 62 };
  it('satır üstü = üst boşluk + başlık + adım × indeks (getItemLayout)', () => {
    expect(rowOffset(0, 64, g)).toBe(76);
    expect(rowOffset(3, 64, g)).toBe(76 + 186);
  });
  it('atlama satırın üstünde üst boşluk kadar pay bırakır (kırpılmaz)', () => {
    expect(jumpOffset(3, 64, g)).toBe(rowOffset(3, 64, g) - 12);
    expect(jumpOffset(0, 0, g)).toBe(0);
  });
});

describe('wantsFullList', () => {
  it('aramasız ve sonraki sayfa varken çeker', () => {
    expect(wantsFullList({ searching: false, count: 200, hasMore: true })).toBe(true);
  });
  it('aramada / son sayfada çekmez', () => {
    expect(wantsFullList({ searching: true, count: 200, hasMore: true })).toBe(false);
    expect(wantsFullList({ searching: false, count: 200, hasMore: false })).toBe(false);
  });
  it('tavanda durur (500 üstü sonsuz kaydırmaya kalır)', () => {
    expect(wantsFullList({ searching: false, count: ALPHA_STRIP_MAX, hasMore: true })).toBe(false);
  });
});

describe('initialLetter', () => {
  it('Türkçe harfler kendi kovasında', () => {
    expect(['Çelik', 'Ğ', 'Öz', 'Şahin', 'Ümit'].map(initialLetter)).toEqual(['Ç', 'Ğ', 'Ö', 'Ş', 'Ü']);
  });
  it('I / İ ayrımı (küçük ı → I, küçük i → İ)', () => {
    expect(initialLetter('ılgaz tekstil')).toBe('I');
    expect(initialLetter('istanbul örme')).toBe('İ');
    expect(initialLetter('IŞIK')).toBe('I');
    expect(initialLetter('İPEK')).toBe('İ');
  });
  it('küçük harfle başlayan ad büyük harf kovasına düşer, baştaki boşluk atlanır', () => {
    expect(initialLetter('  ahmet')).toBe('A');
    expect(initialLetter('çağrı')).toBe('Ç');
  });
  it('rakam / noktalama / boş → #', () => {
    expect(initialLetter('3M Tekstil')).toBe('#');
    expect(initialLetter('(Eski) Cari')).toBe('#');
    expect(initialLetter('')).toBe('#');
    expect(initialLetter(null)).toBe('#');
  });
  it('şapkalı harf taban harfte; Q/W/X kendi kovasında', () => {
    expect(initialLetter('Âlem')).toBe('A');
    expect(initialLetter('îmaj')).toBe('İ');
    expect(initialLetter('World')).toBe('W');
  });
});

describe('alphaSections', () => {
  it('her harfin İLK indeksi, yalnız karşılığı olan harfler', () => {
    const names = ['1. Örme', 'Akın', 'aslan', 'Bora', 'Çağ', 'Irmak', 'İpek', 'Zeki'];
    expect(alphaSections(names)).toEqual([
      { letter: '#', index: 0 },
      { letter: 'A', index: 1 },
      { letter: 'B', index: 3 },
      { letter: 'Ç', index: 4 },
      { letter: 'I', index: 5 },
      { letter: 'İ', index: 6 },
      { letter: 'Z', index: 7 },
    ]);
  });
  it('alfabe sırası (sunucu sırası beklenmedik olsa da şerit karışmaz)', () => {
    expect(alphaSections(['Zeki', 'Ahmet', 'Çağ', 'Cem']).map((s) => s.letter)).toEqual(['A', 'C', 'Ç', 'Z']);
  });
  it('tek harf / boş liste', () => {
    expect(alphaSections(['Ali', 'Ayşe'])).toEqual([{ letter: 'A', index: 0 }]);
    expect(alphaSections([])).toEqual([]);
  });
});

describe('stripLayout + letterAtOffset', () => {
  it('az harfte sütun dikey ortalanır', () => {
    expect(stripLayout(400, 4, 20)).toEqual({ cell: 20, top: 160 });
  });
  it('sığmazsa hücre küçülür, boşluk 0', () => {
    expect(stripLayout(300, 30, 20)).toEqual({ cell: 10, top: 0 });
  });
  it('y → harf indeksi', () => {
    const l = stripLayout(400, 4, 20);
    expect(letterAtOffset(160, l, 4)).toBe(0);
    expect(letterAtOffset(185, l, 4)).toBe(1);
    expect(letterAtOffset(239, l, 4)).toBe(3);
  });
  it('sınır dışı y en yakın uca kenetlenir', () => {
    const l = stripLayout(400, 4, 20);
    expect(letterAtOffset(-50, l, 4)).toBe(0);
    expect(letterAtOffset(10, l, 4)).toBe(0);
    expect(letterAtOffset(999, l, 4)).toBe(3);
    expect(letterAtOffset(100, l, 0)).toBe(-1);
  });
});

describe('alphaStripMode', () => {
  const base = { searching: false, count: 120, hasMore: false, sectionCount: 12 };
  it('tam liste yüklü → strip', () => {
    expect(alphaStripMode(base)).toBe('strip');
  });
  it('arama yazılınca off', () => {
    expect(alphaStripMode({ ...base, searching: true })).toBe('off');
  });
  it('sayfalar geliyor → loading', () => {
    expect(alphaStripMode({ ...base, count: 200, hasMore: true })).toBe('loading');
  });
  it('500 üstü → off (sonsuz kaydırma kalır)', () => {
    expect(alphaStripMode({ ...base, count: ALPHA_STRIP_MAX + 1 })).toBe('off');
    expect(alphaStripMode({ ...base, count: ALPHA_STRIP_MAX, hasMore: true })).toBe('off');
    expect(alphaStripMode({ ...base, count: ALPHA_STRIP_MAX })).toBe('strip');
  });
  it('tek harfte şerit yok', () => {
    expect(alphaStripMode({ ...base, sectionCount: 1 })).toBe('off');
  });
});
