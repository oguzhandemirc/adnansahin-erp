import type { MobileScreenKey } from '../types/permissions';

export type RootStackParamList = {
  Pairing: undefined;
  Login: undefined;
  Main: undefined;
  NoAccess: undefined;
  // Ayarlar bir MENÜ; her başlık kendi alt sayfasını push eder (bkz.
  // screens/Common/settings/). DevicePairing de bu menünün bir satırıdır.
  Settings: undefined;
  SettingsServer: undefined;
  SettingsPlaceHardware: undefined;
  SettingsScanner: undefined;
  /** Kişisel çalışma tercihleri (fason varsayılanı) — kullanıcıya bağlı, cihaza değil. */
  SettingsWorkPreferences: undefined;
  SettingsUpdate: undefined;
  SettingsSurumNotlari: undefined;
  DevicePairing: undefined;
  // Destek (Etkili Destek talepleri) — modül değil, izinsiz; yalnız `/api/destek/durum`
  // etkinken giriş görünür. Taslak (ekran görüntüsü) `destekTaslakStore`da taşınır.
  DestekYeni: undefined;
  DestekCizim: undefined;
  DestekTaleplerim: undefined;
  DestekDetay: { id: string; number?: string };
};

/**
 * Parametre ALAN modül ekranları. Modül ekranlarının varsayılanı parametresizdir
 * (aşağıdaki `Record<...>`), ama biri parametre alacaksa **Record'dan dışlanmalı**:
 * kesişim (`&`) alan tiplerini birleştirir, `{ workOrderId?: string } & undefined`
 * = `never` olur ve o rotaya navigate etmek derlenmez. Bu yüzden anahtar burada
 * tanımlanır, `Exclude` ile Record'dan çıkarılır.
 */
type ParameterizedScreenKey = 'FasonSevk';

export type MainStackParamList = {
  ModuleSelect: undefined;
  // Modül değil — Tartı/Paket & Sevkiyat'tan push edilen alt sayfalar (yetki-bağımsız).
  // Cari/parti ekranından açılınca o cariye süzülü başlar (masaüstü "Sevkiyatlar" → `filter[customerId]`).
  SevkiyatGecmisi: { customerId: string; customerName: string } | undefined;
  // "Tüm Çuvallar" (masaüstü `SacksListView`); `customerless` = müşterisiz (genel stok) kilitli.
  SackSearch: { customerless?: boolean } | undefined;
  SevkiyatDetay: { shipmentId: string; shipmentNo?: string };
  // Çuval Havuzu: müşteri workspace'i (çuval aç/okut/tart). branchId opsiyonel.
  // packingGroupId: açılışta ön seçili parti (`'none'` = partisiz havuz); yoksa seçim boş (bugünkü davranış).
  Paketleme: { customerId: string; branchId?: string | null; packingGroupId?: string | 'none' };
  // Sevkiyat girişinin parti adımı (yalnız sevk partisi modunda): cari → havuz / açık partiler.
  SevkParti: { customerId: string; customerName: string };
  // Paketleme parti görünümünün "Sevk Et"i (masaüstü "Sevkiyat Kur" penceresi): dokunma anında
  // görünen DOLU çuvalların id'leri; ayrıntı (not, kg, şube) `['pool-sacks', customerId]` önbelleğinden.
  SevkKur: { customerId: string; branchId: string | null; packingGroupId: string | 'none'; sackIds: string[] };
  CuvalDuzelt: undefined;
  HizliSiparis: undefined;
  KartelaSevkGecmisi: undefined;
  KartelaKabulGecmisi: undefined;
  FasonSevkGecmisi: undefined;
  IadeGecmisi: undefined;
  /**
   * Fason Sevk — ModuleSelect'ten parametresiz açılır; Fason Kabul'deki
   * NEEDS_DISPATCH aksiyon kartı ("Fason Sevk'e Git") iş emrini seçili getirir.
   * Parametre TEK SEFERLİKTİR: ekran uyguladıktan sonra temizler.
   */
  FasonSevk: { workOrderId?: string } | undefined;
} & Record<Exclude<MobileScreenKey, ParameterizedScreenKey>, undefined>;
