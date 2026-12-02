// BEKÇİ — aktif çuval kendiliğinden AÇIK (2026-12-02 kullanıcı kararı).
// Negatif sonda: `expandForActive` aynı id'de de açtı → "⭐ elle kapatılan yeniden açılmaz"
// kırmızı; satıra dokunuş `seen`i güncellemedi → "⭐ dokunuşun ardından gelen aktifleşme" kırmızı.
import { EMPTY_EXPAND, expandForActive, toggleExpand } from './sackExpand';

const ids = (s: { open: ReadonlySet<string> }) => [...s.open].sort();

describe('aktif çuval kendiliğinden açık', () => {
  it('ilk aktif (yeni açılan / son çuval) açılır', () => {
    expect(ids(expandForActive(EMPTY_EXPAND, 'a'))).toEqual(['a']);
  });
  it('okutmayla aktif değişince yeni açılır, kendiliğinden açılmış önceki kapanır', () => {
    const s = expandForActive(expandForActive(EMPTY_EXPAND, 'a'), 'b');
    expect(ids(s)).toEqual(['b']);
  });
  it('aktif yok (liste boşaldı) → kendiliğinden açılmış kapanır', () => {
    expect(ids(expandForActive(expandForActive(EMPTY_EXPAND, 'a'), null))).toEqual([]);
  });
  it('kullanıcının elle açtığı çuval aktif değişince KAPANMAZ', () => {
    let s = toggleExpand(EMPTY_EXPAND, 'x');
    s = expandForActive(s, 'x');
    s = expandForActive(s, 'b');
    expect(ids(s)).toEqual(['b', 'x']);
  });
});

describe('kullanıcı kararı korunur', () => {
  it('⭐ elle kapatılan aktif çuval aynı çuval için yeniden açılmaz', () => {
    let s = expandForActive(EMPTY_EXPAND, 'a');
    s = toggleExpand(s, 'a');
    expect(ids(s)).toEqual([]);
    s = expandForActive(s, 'a');
    expect(ids(s)).toEqual([]);
  });
  it('⭐ dokunuşun ardından gelen aktifleşme satırı tersine çevirmez', () => {
    // Açık, aktif olmayan satıra dokunmak onu kapatır VE aktif yapar; aktifleşme onu yeniden açmamalı.
    let s = expandForActive(EMPTY_EXPAND, 'a');
    s = toggleExpand(s, 'x'); // x açılır, a (kendiliğinden) kapanır
    s = toggleExpand(s, 'x'); // x kapanır
    s = expandForActive(s, 'x');
    expect(ids(s)).toEqual([]);
  });
  it('kapatılan çuval aktif başka çuvala geçip geri dönünce yeniden açılır', () => {
    let s = expandForActive(EMPTY_EXPAND, 'a');
    s = toggleExpand(s, 'a');
    s = expandForActive(s, 'b');
    s = expandForActive(s, 'a');
    expect(ids(s)).toEqual(['a']);
  });
});
