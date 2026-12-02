// BEKÇİ — Sevkiyat Kur önizleme adımı ve sunucu yanıtı. Negatif sonda: `shipmentErrorText`
// masaüstü kutu cümlesini bıraktı → "⭐ kapsama reddi" kırmızı.
import { shipmentErrorText } from './sevkOnizleme';

describe('shipmentErrorText — sunucu reddi Türkçe ve uygulanabilir', () => {
  it('⭐ kapsama reddi (block) masaüstü kutusunu değil tablet çaresini söyler', () => {
    const t = shipmentErrorText(
      "Seçili siparişlere yazılamayan ~120 m mal var (fazla ya da spec'i tutmayan). Bu metraj sipariş defterine İŞLENMEZ; sipariş \"Açık\" kalır. Devam etmek için 'Siparişsiz/fazla mal' kutusunu işaretleyin.",
    );
    expect(t).not.toContain('kutusunu');
    expect(t).toContain('~120 m');
    expect(t).toContain('işaretini kaldırırsanız');
  });
  it('diğer nedenler aynen; boş mesaj genel metne düşer', () => {
    expect(shipmentErrorText('Çuval başka sevkiyatta')).toBe('Çuval başka sevkiyatta');
    expect(shipmentErrorText('  ')).toBe('Sevkiyat kurulamadı.');
  });
});
