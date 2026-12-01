import { apiClient } from './api';
import type { ApiResponse, CursorPaginatedResponse } from '../types/api';

// =============================================================================
// Tartı/Paket + Sevkiyat — ÇUVAL DEPO sözleşmesi (/api/shipping)
// Çuval MÜŞTERİYE ait (opsiyonel), sevkiyattan bağımsız yaşar. Akış:
//   1) Çuval aç → openSack(customerId?)                    → havuzda
//   2) Top/kartela çuvala okut → scanIntoSack(sackId)
//   3) Tart + kod → weighSack                              → çuval depoda hazır
//   4) Havuzdaki çuvallardan sevkiyat kur → createShipmentFromSacks
//        • Sevk onayı KAPALI (varsayılan) → doğrudan sevk (DISPATCHED, dispatched=true)
//        • Sevk onayı AÇIK → PLANNED kalır; çıkış ayrıca dispatch ile onaylanır
// Karşılanma spec-toplam (SackAllocation defteri) — top→sipariş bağı YOK.
// =============================================================================

// PLANNED (planlı) | DISPATCHED (sevk edildi) | CANCELLED (iptal)
export type ShipmentStatus = 'PLANNED' | 'DISPATCHED' | 'CANCELLED';
/** Saha #19+#22: yurtiçi/yurtdışı sevkiyat kapsamı. */
export type ShipmentDestination = 'DOMESTIC' | 'EXPORT';

/** Sevk yönü kilidi (`GET /shipping/destination-lock`) — yön seçilmez, buradan okunur. */
export interface DestinationLock {
  destination: ShipmentDestination | null;
  source: 'BRANCH' | 'CUSTOMER' | null;
  exportCode: string | null;
  quickShipBlockedReason: string | null;
}
export const shipmentDestinationLabels: Record<ShipmentDestination, string> = {
  DOMESTIC: 'Yurtiçi',
  EXPORT: 'Yurtdışı',
};

export const SHIPMENT_STATUS_TR: Record<ShipmentStatus, string> = {
  PLANNED: 'Planlı',
  DISPATCHED: 'Sevk Edildi',
  CANCELLED: 'İptal',
};

interface Ref {
  id: string;
  code?: string;
  name: string;
}

// ── Cari kapısı — `GET /shipping/sack-search/customers` (masaüstü `SackEntryGate` ile AYNI sözleşme) ──
/** Kapı satırı — `customerId: null` = müşterisiz (genel stok) kovası (yalnız ilk sayfada, aramasızken). */
export interface SackCustomerBucket {
  customerId: string | null;
  name: string;
  code: string | null;
  sackCount: number;
  /** Kapsamdaki çuvallardaki top sayısı (opsiyonel — eski backend göndermez). */
  rollCount?: number;
  /** Açık sevk partisi sayısı — yalnız sevk partisi modunda gelir. */
  openLotCount?: number;
}
/** Sayfalı yanıt (keyset) — `nextCursor` null ise son sayfa. */
export interface SackCustomerPage {
  items: SackCustomerBucket[];
  nextCursor: string | null;
}

/** Cari çalışma alanı özeti — `GET /shipping/packing-groups/summary` (yalnız sevk partisi modu; kapalıyken 400). */
export interface PackingLotCustomerSummary {
  customer: { id: string; name: string };
  ungrouped: { sackCount: number; rollCount: number; totalQty: number; weightKg: number | null };
  openLotCount: number;
  closedLotCount: number;
  /** Carinin sevk edilmemiş (havuz + açık parti) tartısız çuvalları (opsiyonel: eski backend göndermez). */
  unweighedSackCount?: number;
}

/** Tartılmamış çuval listesi satırı — `GET /shipping/sack-search` (`filter[weighed]=false`) alt kümesi. */
export interface UnweighedSackRow {
  id: string;
  sackNo: string;
  packingGroup: { id: string; name: string } | null;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
}

/** Toplu dağıtma önizlemesi — `POST /shipping/sacks/distribute/preview` (yazma yok; etkilenen her top). */
export interface DistributePreview {
  sacks: {
    sackId: string;
    sackNo: string;
    rollCount: number;
    swatchCount: number;
    totalMeters: number;
    /** Dolu ise çuval dağıtılamaz (sevkiyata atanmış) — sebebiyle listelenir. */
    engel: string | null;
    rolls: { id: string; barcode: string | null; item: string | null; color: string | null; meters: number }[];
  }[];
  bulunamayan: string[];
  ozet: { secilen: number; dagitilacak: number; engelli: number; toplamTop: number; toplamMetraj: number };
}

/** Toplu dağıtma sonucu — `POST /shipping/sacks/distribute/bulk`. Atlanan çuval sebebiyle döner. */
export interface BulkDistributeResult {
  dagitilan: { sackId: string; sackNo: string; removedRolls: number; removedSwatches: number }[];
  atlanan: { sackId: string; sackNo: string; sebep: string }[];
}

/** Toplu iz sonucu — `POST /shipping/sacks/tags/bulk` (sevk edilmiş çuval `skipped`ta, 409 yok). */
export interface BulkTagResult {
  added: number;
  removed: number;
  skipped: { sackId: string; reason: string }[];
}

/** Cari değiştirme yanıtı — `POST /shipping/sacks/:id/customer`. `labelsStale` > 0 → toplar yeniden etiketlenmeli. */
export interface SackReassignResult {
  customerId: string | null;
  customerName: string | null;
  branchId: string | null;
  labelsStale?: number;
}

/** `GET /shipping/sacks/:id/contents` — kullanılan alt küme (top kalitesi). */
export interface SackContentsLite {
  id: string;
  rolls: { id: string; qualityGrade: string | null }[];
}

/** `GET /shipping/sacks/:id/contents` — tek çuval çalışma alanı (müşterisiz çuval ekranı) için alt küme. */
export interface SackDetail {
  id: string;
  sackNo: string;
  /** Prisma Decimal — metin gelebilir; `musterisizCuval.ts` sayıya çevirir. */
  weightKg: number | string | null;
  customer: { id: string; name: string } | null;
  notes: string | null;
  shipment: { id: string; shipmentNo: string; status: ShipmentStatus } | null;
  rolls: {
    id: string;
    barcode: string | null;
    currentQty: number | string;
    width: number | string | null;
    qualityGrade: string | null;
    item: { id: string; name: string };
    color: { id: string; name: string; hex: string | null } | null;
  }[];
  swatches: { id: string; barcode: string | null; item: { id: string; name: string }; color: { id: string; name: string } | null }[];
}

/** Top aktarma hedefi — `GET /shipping/sack-search` (scope=POOL) satırının kullanılan alt kümesi. */
export interface SackTargetRow {
  id: string;
  sackNo: string;
  customer: { id: string; name: string } | null;
  rollCount: number;
  totalQty: number;
  swatchCount: number;
}

/** "Tüm Çuvallar" satırı — `GET /shipping/sack-search` yanıtının kullanılan alt kümesi (`shipment` null = depoda). */
export interface SackSearchRow {
  id: string;
  sackNo: string;
  weightKg: number | null;
  hasNote: boolean;
  /** Notun ilk 80 karakteri (Sevkiyat Kur not uyarısı). */
  notePreview?: string | null;
  tags?: PoolSackTag[];
  customer: { id: string; name: string } | null;
  branch?: { id: string; code?: string | null; name: string } | null;
  packingGroup: { id: string; name: string } | null;
  shipment: { id: string; shipmentNo: string; status: ShipmentStatus } | null;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
}

/** Okutma çözümü için çuval satırı — `GET /shipping/sack-search` yanıtının kullanılan alt kümesi. */
export interface SackScanRow {
  id: string;
  sackNo: string;
  customer: { id: string; name: string } | null;
  packingGroup: { id: string; name: string } | null;
}

// ── Müşterinin havuz çuvalları (Paketleme workspace canlı kaynağı) ──
export interface PoolSackRoll {
  id: string;
  barcode: string | null;
  width: number | null;
  currentQty: number;
  item: { code: string; name: string };
  color: { code: string; name: string; hex: string | null } | null;
}
export interface PoolSackSwatch {
  id: string;
  barcode: string | null;
  item: { code: string; name: string };
  color: { code: string; name: string } | null;
}
/**
 * Çuval izi (etiket) — satırda çip. Tablette iz Sevkiyat parti görünümünden bırakılır/kaldırılır
 * (`SackTagsSheet`, toplu uç `POST /shipping/sacks/tags/bulk`; 2026-12-01).
 *
 * ⚠️ `isActive:false` → katalogdan çıkarılmış etiket; ESKİ atama görünmeye devam
 * eder (çip soluk çizilir). Gizlemek, rafta duran fiziksel işaretle ekranı
 * çelişkiye sokardı.
 */
export interface PoolSackTag {
  id: string;
  code: string;
  name: string;
  hex: string;
  isActive: boolean;
}
export interface PoolSack {
  id: string;
  sackNo: string;  weightKg: number | null;
  /** Tartı izi — kartta "✓ 14:22" (tek dokunuş tartıdan sonra tartıldı göstergesi). */
  weighedAt: string | null;
  /** Çuval yorumu — iç serbest not ("kendimiz için"). */
  notes: string | null;
  /**
   * Etkin izler (sevkte temizlenenler backend'de zaten süzülür).
   * ⚠️ Ayrı bir etiket SAYACI YOK ve EKLENMEZ — Sevk Kapısı ile `/pool` zaten
   * iki farklı rakam üretiyor, üçüncüsü olmasın. Sayı isteyen `tags.length` okur.
   * Eski backend bu alanı GÖNDERMEZ → `?? []` ile okunmalı (opsiyonel).
   */
  tags?: PoolSackTag[];
  /**
   * Paketleme grubu (çalışma yaftası) — NULL = "Gruplanmamış". Paketleme ekranı
   * grup seçiliyse listeyi ve "Hemen Sevk Et" kümesini bu alana göre süzer
   * (`packingGroupSelection.ts`). Eski backend alanı GÖNDERMEZ → `undefined`,
   * gruplanmamış sayılır (opsiyonel).
   */
  packingGroupId?: string | null;
  branch: { id: string; name: string } | null;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
  rolls: PoolSackRoll[];
  swatches: PoolSackSwatch[];
}
/** Canlı paketleme grubu — `GET /shipping/packing-groups` (backend `PackingGroupDto`nun tablet aynası, salt okuma). */
export interface PackingGroupSummary {
  id: string;
  /** Kalıcı parti kodu `PRT-YYMM-NNNN` (opsiyonel: eski backend göndermez). */
  code?: string;
  name: string;
  /** Doğuş anı — parti listesi en yeni üstte sıralanır (opsiyonel). */
  createdAt?: string;
  seq: number | null;
  note: string | null;
  sackCount: number;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
  weightKg: number | null;
  /** Sevk partisi durumu (opsiyonel: eski backend göndermez; liste varsayılanı OPEN). */
  status?: 'OPEN' | 'CLOSED';
  /** Sevkiyata bağlanmış (partide numarasıyla kalan) çuval sayısı — "Sil" yalnız 0 iken. */
  shippedSackCount?: number;
}
export interface CustomerPoolSacks {
  /** `defaultDestination`: sevk hedefi VARSAYILANI (kilit değil) — paketleme ekranı seçiciyi buradan başlatır. */
  customer: { id: string; code: string; name: string; defaultDestination?: ShipmentDestination | null };
  sacks: PoolSack[];
}

/** openSack dönüşü — yeni açılan (boş) havuz çuvalı. Müşteri opsiyonel. */
export interface OpenedSack {
  id: string;
  sackNo: string;  weightKg: number | null;
  customerId: string | null;
  branchId: string | null;
}

/** scanIntoSack dönüşü. */
export interface ScanResult {
  kind: 'ROLL' | 'SWATCH';
  rollId?: string;
  swatchId?: string;
  sackId: string;
  currentQty?: number;
}

/** createShipmentFromSacks dönüşü. Sevk onayı kapalıyken backend doğrudan sevk eder. */
export interface CreatedShipment {
  id: string;
  shipmentNo: string;
  status: ShipmentStatus;
  /** true → doğrudan sevk edildi (onay kapalı); false → PLANNED kaldı (onay açık, ayrıca dispatch). */
  dispatched: boolean;
}

/** previewCreateShipment — karşılanan sipariş satırı (spec-toplam defterinden). */
export interface ShipmentPreviewLine {
  lineId: string;
  orderNumber: string;
  item: string;
  color: string | null;
  width: number | null;
  need: number;
  allocated: number;
}
/** previewCreateShipment dönüşü — salt-okunur kurulum önizlemesi. */
export interface ShipmentPreview {
  sacks: unknown[];
  lines: ShipmentPreviewLine[];
  warnings: string[];
  totals: { totalMeters: number; sackCount: number; surplusMeters: number };
}

/** `GET /shipping/open-orders` satırı — masaüstü `OpenOrder` aynası (yalnız okunan alanlar). */
export interface OpenOrderLine {
  lineId: string;
  item: { id: string; code: string; name: string };
  color: { id: string; code: string; name: string } | null;
  width: number | null;
  requested: number;
  shipped: number;
  openQty: number;
}
export interface OpenOrder {
  order: { id: string; orderNumber: string; status: string; deadline: string | null };
  lines: OpenOrderLine[];
}

/** `POST /shipping/sacks/mismatch-check` sinyali (masaüstü `ContentMismatchBanner` aynası). */
export interface SackMismatchSignal {
  kind: 'LABEL_DIFFERS' | 'OTHER_CUSTOMER' | 'SECOND_QUALITY';
  severity: 'warning' | 'info';
  rollId: string;
  barcode: string | null;
  message: string;
}

// ── Sevkiyat detayı ──
export interface ShipmentDetailLine {
  lineId: string;
  item: { id: string; code: string; name: string };
  color: { id: string; code: string; name: string } | null;
  width: number | null;
  customerItemName: string | null;
  customerColorName: string | null;
  requested: number;
  shipped: number;
  openQty: number;
  thisShipment: number;
}
export interface ShipmentDetailOrder {
  id: string;
  orderNumber: string;
  status: string;
  deadline: string | null;
  lines: ShipmentDetailLine[];
}
export interface ShipmentDetailRoll {
  id: string;
  barcode: string | null;
  item: { code: string; name: string };
  color: { code: string; name: string } | null;
  width: number | null;
  currentQty: number;
  /** İçinde bulunduğu çuval. */
  sackId?: string | null;
}

/** Çuval içeriğindeki top (sack.rolls). */
export interface SackRoll {
  id: string;
  barcode: string | null;
  width: number | null;
  currentQty: number;
  item: { code: string; name: string };
  color: { code: string; name: string } | null;
  /**
   * DOLUYSA: sevk edildi ama sonradan iade alındı. Satır çuval içeriğinde KALIR —
   * "hangi çuvalda ne gitti" sevk anının sorusudur ve iade onu geriye dönük
   * değiştiremez (kök CLAUDE.md brüt kuralı). Mobil bugün per-top satır basmıyor;
   * alan sözleşmenin parçası olsun ve satır basan bir ekran eklendiğinde işaret
   * hazır olsun diye tanımlı.
   */
  returned?: {
    returnId: string;
    returnedAt: string;
    reasonName: string | null;
    reasonColor: string | null;
  } | null;
}
export interface SackSwatch {
  id: string;
  barcode: string | null;
  length: number | null;
  width: number | null;
  item: { code: string; name: string } | null;
  color: { code: string; name: string } | null;
}
export interface SackProductSummary {
  itemCode: string;
  itemName: string;
  colorCode: string | null;
  colorName: string | null;
  width: number | null;
  totalQty: number;
  rollCount: number;
}
export interface ShipmentSack {
  id: string;
  sackNo: string;
  seq: number | null;
  /** Operatörün çuval üstüne yazdığı kod. */  weightKg: number | null;
  /** BRÜT: hâlâ çuvalda olanlar + bu çuvaldan iade alınanlar (`returned` dolu). */
  rolls: SackRoll[];
  swatches: SackSwatch[];
  productSummary: SackProductSummary[];
  /** BRÜT top adedi — sevk anında bu çuvalda ne gittiyse o (iade onu düşürmez). */
  rollCount: number;
  /** Bunların kaçı sonradan iade alındı — çuval başlığındaki "N iade" işareti. */
  returnedCount: number;
  /** İade alınan metraj; `rollCount`/`productSummary` toplamının İÇİNDEDİR. */
  returnedQty: number;
  swatchCount: number;
}
/** Bu sevkiyattan iade edilmiş top (RollReturn'den). */
export interface ShipmentReturnedRoll {
  id: string;
  barcode: string | null;
  item: { code: string; name: string } | null;
  color: { code: string; name: string } | null;
  width: number | null;
  qty: number;
  returnedAt: string;
  reasonName: string | null;
  reasonColor: string | null;
}
export interface ShipmentDetail {
  id: string;
  shipmentNo: string;
  status: ShipmentStatus;
  destination: ShipmentDestination;
  procedureCode: string | null;
  /**
   * Araca yüklenen çuval adedi beyanı (annotation; null = beyan yok). Eski backend
   * göndermeyebilir → opsiyonel, `?? null` ile okunur.
   */
  manualSackCount?: number | null;
  plateNumber: string | null;
  driverName: string | null;
  carrier: string | null;
  dispatchedAt: string | null;
  customer: Ref;
  branch: { id: string; name: string } | null;
  orders: ShipmentDetailOrder[];
  rolls: ShipmentDetailRoll[];
  swatches: { id: string; barcode: string | null; length: number; width: number | null }[];
  sacks: ShipmentSack[];
  returnedRolls: ShipmentReturnedRoll[];
  summary: {
    rollCount: number;
    swatchCount: number;
    totalMeters: number;
    sackCount: number;
    totalKg: number;
    returnedCount: number;
    returnedMeters: number;
  };
}

export interface ShipmentListItem {
  id: string;
  shipmentNo: string;
  status: ShipmentStatus;
  plateNumber: string | null;
  driverName: string | null;
  carrier: string | null;
  dispatchedAt: string | null;
  createdAt: string;
  customer: Ref;
  branch: { id: string; name: string } | null;
  _count: { sacks: number; rolls: number; orders: number };
}

export interface ShipmentCancelPreview {
  shipmentId: string;
  shipmentNo: string;
  status: ShipmentStatus;
  customerName: string;
  branchName: string | null;
  canCancel: boolean;
  reason: string | null;
  sackCount: number;
  rollCount: number;
  swatchCount: number;
  affectedOrders: { orderNumber: string; qty: string }[];
}

// ── Sevk kapısı board'u — yalnız PLANNED (sevk bekleyen) sevkiyatlar ──
// LİSTE: hafif kart (rulo içermez, cursor sayfalı). İÇERİK: karta tıklayınca
// lazy gelen tam çuval+rulo dökümü (ShipmentSackContents).
export interface SackStoreShipmentLite {
  id: string;
  shipmentNo: string;
  status: 'PLANNED';
  destination: ShipmentDestination;
  procedureCode: string | null;
  createdAt: string;
  customer: Ref;
  branch: { id: string; name: string } | null;
  sackCount: number;
  rollCount: number;
  totalKg: number;
  totalQty: number;
}

// Çuval içeriği — ürün+renk+en bazında grup (irsaliye-benzeri özet).
export interface SackStoreContent {
  itemName: string;
  colorName: string | null;
  width: number | null;
  qty: number;
  rollCount: number;
}
// Çuvaldaki tek tek top / kartela (barkodlu döküm).
export interface SackStoreRoll {
  id: string;
  barcode: string | null;
  qty: number;
  width: number | null;
  qualityGrade: string;
  item: { id: string; name: string };
  color: { id: string; name: string; hex: string | null } | null;
}
export interface SackStoreSwatch {
  id: string;
  barcode: string | null;
  item: { id: string; name: string };
  color: { id: string; name: string; hex: string | null } | null;
}
export interface SackContentSack {
  id: string;
  sackNo: string;
  seq: number | null;  weightKg: number | null;
  /** Çuval yorumu — sevkteki çuvalda salt-okunur gösterilir. */
  notes: string | null;
  rollCount: number;
  swatchCount: number;
  totalQty: number;
  contents: SackStoreContent[];
  rolls: SackStoreRoll[];
  swatches: SackStoreSwatch[];
}
export interface ShipmentSackContents {
  id: string;
  shipmentNo: string;
  status: 'PLANNED';
  plateNumber: string | null;
  driverName: string | null;
  carrier: string | null;
  customer: Ref;
  branch: { id: string; name: string } | null;
  sackCount: number;
  sacks: SackContentSack[];
}

// Saha #3: locate-roll cevabı — top + bulunduğu çuval/sevkiyat (ikisi de olmayabilir).
export interface LocatedRoll {
  id: string;
  barcode: string;
  status: string;
  currentQty: number;
  width: number | null;
  qualityGrade: string;
  item: { id: string; name: string };
  color: { id: string; name: string; hex: string | null } | null;
  sack: { id: string; sackNo: string; seq: number | null; weightKg: number | null; notes: string | null } | null;
  shipment: {
    id: string;
    shipmentNo: string;
    status: ShipmentStatus;
    customer: { id: string; name: string };
    branch: { id: string; name: string } | null;
  } | null;
}

/** Kartela stoğu: ürün+renk bazında müsait (sevke girmemiş) kartela adedi. */
export interface KartelaStockGroup {
  itemId: string;
  itemCode: string;
  itemName: string;
  colorId: string | null;
  colorName: string | null;
  colorHex: string | null;
  count: number;
}

export const packingService = {
  // ── Sevkiyat giriş kapısı (cari → parti) — masaüstü `SackEntryGate` ile AYNI uçlar ──
  /**
   * Cari kapısı: arama + sıralama + sayfalama SUNUCUDA. Kapsam verilmez (sunucu
   * varsayılanı POOL+PLANNED, masaüstüyle aynı sayı). `withSacksOnly` yalnız
   * AÇIKKEN gönderilir — sunucu varsayılanı "tüm cariler".
   */
  listSackCustomers: (params: {
    search?: string;
    withSacksOnly?: boolean;
    /** Sunucu sıralaması (masaüstü kapı başlıkları); verilmezse sunucu varsayılanı (çuvalı olanlar üstte, sonra ad). */
    sortBy?: 'name' | 'openLotCount' | 'sackCount' | 'rollCount';
    sortOrder?: 'asc' | 'desc';
    cursor?: string;
    limit?: number;
  }): Promise<ApiResponse<SackCustomerPage>> => {
    const q = new URLSearchParams();
    if (params.search?.trim()) q.set('search', params.search.trim());
    if (params.withSacksOnly) q.set('withSacksOnly', '1');
    if (params.sortBy) q.set('sortBy', params.sortBy);
    if (params.sortOrder) q.set('sortOrder', params.sortOrder);
    if (params.cursor) q.set('cursor', params.cursor);
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return apiClient
      .get<ApiResponse<SackCustomerPage>>(`/shipping/sack-search/customers${qs ? '?' + qs : ''}`)
      .then((r) => r.data);
  },

  /** Carinin partisiz havuz özeti — YALNIZ sevk partisi modunda çağrılır (kapalıyken 400). */
  packingLotSummary: (customerId: string): Promise<ApiResponse<PackingLotCustomerSummary>> =>
    apiClient
      .get<ApiResponse<PackingLotCustomerSummary>>(
        `/shipping/packing-groups/summary?customerId=${encodeURIComponent(customerId)}`,
      )
      .then((r) => r.data),

  /**
   * Okutulan koda göre DEPODAKİ (POOL) çuvallar — serbest arama sackNo/cari/sevkiyat
   * no'da geçer; tam eşleşmeyi `resolvePoolScan` seçer (elle kodlu çuval da bulunur).
   */
  findPoolSacks: (code: string): Promise<CursorPaginatedResponse<SackScanRow>> => {
    const q = new URLSearchParams();
    q.set('search', code.trim());
    q.set('filter[scope]', 'POOL');
    q.set('limit', '20');
    return apiClient
      .get<CursorPaginatedResponse<SackScanRow>>(`/shipping/sack-search?${q.toString()}`)
      .then((r) => r.data);
  },

  // =========================================================================
  // ÇUVAL DEPO — çuval aç / okut / tart (sevkiyattan bağımsız)
  // =========================================================================

  /** Yeni (boş) havuz çuvalı aç. Müşteri opsiyonel (müşterisiz havuz da olur).
   *  clientToken: mantıksal deneme başına BİR kez üretilir, retry AYNI token'la
   *  gider — timeout-retry'de mükerrer boş çuval önlenir (backend replay). */
  openSack: (body: {
    customerId?: string | null;
    branchId?: string | null;
    weightKg?: number | null;
    clientToken?: string;
    /** Sevk partisi: çuval bu partide doğar (YALNIZ parti modunda gönderilir; kapalıyken sunucu 400). */
    packingGroupId?: string;
  }): Promise<ApiResponse<OpenedSack>> =>
    apiClient.post<ApiResponse<OpenedSack>>('/shipping/sacks', body).then((r) => r.data),

  /** Barkod okut → top/kartelayı AÇIK havuz çuvalına ekle (veya aynı müşterinin açık çuvalları arası taşı). */
  scanIntoSack: (sackId: string, barcode: string): Promise<ApiResponse<ScanResult>> =>
    apiClient.post<ApiResponse<ScanResult>>(`/shipping/sacks/${sackId}/scan`, { barcode }).then((r) => r.data),

  /** Seçerek kartela ekle (barkodsuz) — ürün+renk+adet → açık çuvala N müsait kartela. */
  addKartelaToSack: (
    sackId: string,
    body: { itemId: string; colorId: string | null; count: number },
  ): Promise<ApiResponse<{ added: number; swatchIds: string[]; sackId: string }>> =>
    apiClient
      .post<ApiResponse<{ added: number; swatchIds: string[]; sackId: string }>>(
        `/shipping/sacks/${sackId}/add-kartela`,
        body,
      )
      .then((r) => r.data),

  /**
   * Çuval brüt tartısını güncelle (havuz çuvalı).
   * `source` = tartının KAYNAĞI; backend simüle kantar korumasının girdisi
   * (`shipping.simulatedWeightEnabled` kapalıyken SIMULATED → 400). Verilmezse
   * backend MANUAL varsayar (eski istemci geri uyumu).
   */
  weighSack: (
    sackId: string,
    body: { weightKg: number; source?: 'SCALE' | 'MANUAL' | 'SIMULATED' },
  ): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/sacks/${sackId}/weigh`, body).then((r) => r.data),

  /**
   * Çuval yorumunu yaz/temizle — iç serbest not. Çuvalın DURUMU fark etmez:
   * sevkiyata atanmış veya sevk edilmiş çuvala da yazılabilir (annotation).
   * Boş/null → yorum temizlenir.
   */
  setSackNotes: (sackId: string, notes: string | null): Promise<ApiResponse<{ sackId: string; notes: string | null }>> =>
    apiClient
      .post<ApiResponse<{ sackId: string; notes: string | null }>>(`/shipping/sacks/${sackId}/notes`, { notes })
      .then((r) => r.data),

  /** Çuval yorumunu oku (tam metin — liste kırpılmış önizleme döner). */
  getSackNotes: (sackId: string): Promise<ApiResponse<{ notes: string | null }>> =>
    apiClient.get<ApiResponse<{ notes: string | null }>>(`/shipping/sacks/${sackId}/notes`).then((r) => r.data),

  /** Havuz çuvalını sil. withContents=true → dolu çuval içeriğiyle silinir (toplar depoya döner). */
  removeSack: (sackId: string, withContents?: boolean): Promise<ApiResponse<unknown>> =>
    apiClient
      .post<ApiResponse<unknown>>(`/shipping/sacks/${sackId}/remove`, withContents ? { withContents: true } : {})
      .then((r) => r.data),

  /** Topu açık çuvaldan çıkar → serbest depoya döner. */
  removeRollFromSack: (rollId: string): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/rolls/${rollId}/remove-from-sack`, {}).then((r) => r.data),

  /** Kartelayı açık çuvaldan çıkar. */
  removeSwatchFromSack: (swatchId: string): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/swatches/${swatchId}/remove-from-sack`, {}).then((r) => r.data),

  /** Topu bir açık çuvaldan diğerine taşı (aynı müşteri). */
  moveRollToSack: (rollId: string, sackId: string): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/rolls/${rollId}/move-sack`, { sackId }).then((r) => r.data),

  /** Bir müşterinin havuz çuvalları — içerikleriyle. Paketleme workspace kaynağı. */
  getDestinationLock: (customerId: string, branchId: string | null): Promise<DestinationLock> =>
    apiClient
      .get<ApiResponse<DestinationLock>>('/shipping/destination-lock', {
        params: { customerId, ...(branchId ? { branchId } : {}) },
      })
      .then((r) => r.data.data),

  listCustomerPoolSacks: (customerId: string): Promise<ApiResponse<CustomerPoolSacks>> =>
    apiClient
      .get<ApiResponse<CustomerPoolSacks>>(`/shipping/pool/sacks?customerId=${encodeURIComponent(customerId)}`)
      .then((r) => r.data),

  /** Carinin CANLI paketleme grupları (sevk partisi modunda: AÇIK partiler — sunucu varsayılanı OPEN).
   *  Yalnız `packingGroupsEnabled` açıkken çağrılır; parti yönetimi aşağıda (yalnız sevk partisi modunda). */
  listPackingGroups: (customerId: string): Promise<ApiResponse<PackingGroupSummary[]>> =>
    apiClient
      .get<ApiResponse<PackingGroupSummary[]>>(`/shipping/packing-groups?customerId=${encodeURIComponent(customerId)}`)
      .then((r) => r.data),

  /**
   * YENİ (boş) sevk partisi — masaüstü "Sevk Partisi Oluştur" ikizi: çuvalsız, ad sunucuda
   * otomatik numaralanır (ad/not gönderilmez, masaüstü de göndermez). Yalnız sevk partisi
   * modunda geçerli (grup modunda sunucu "En az bir çuval seçin" der). `clientToken` mantıksal
   * deneme başına bir kez (replay tek kayıt).
   */
  createEmptyPackingLot: (body: { customerId: string; clientToken: string }): Promise<ApiResponse<PackingGroupSummary>> =>
    apiClient
      .post<ApiResponse<PackingGroupSummary>>('/shipping/packing-groups', {
        customerId: body.customerId,
        sackIds: [],
        clientToken: body.clientToken,
      })
      .then((r) => r.data),

  // ── Sevk partisi YÖNETİMİ — masaüstü `sackHubService` ile AYNI uçlar ve gövdeler ──

  /** Ad (override) ve/veya not. Ad elle değişirse sunucu `seq`i düşürür. `note: null` = temizle. */
  updatePackingGroup: (groupId: string, body: { name?: string; note: string | null }): Promise<ApiResponse<PackingGroupSummary>> =>
    apiClient.patch<ApiResponse<PackingGroupSummary>>(`/shipping/packing-groups/${groupId}`, body).then((r) => r.data),

  /** "Partiye Al" → yeni parti: seçili çuvallarla doğar, ad sunucuda numaralanır; token deneme başına. */
  createPackingGroupWithSacks: (body: {
    customerId: string;
    sackIds: string[];
    note?: string;
    clientToken: string;
  }): Promise<ApiResponse<PackingGroupSummary>> =>
    apiClient.post<ApiResponse<PackingGroupSummary>>('/shipping/packing-groups', body).then((r) => r.data),

  /** "Partiye Al" → var olan açık parti (hedefte yeni ambalaj no). */
  addSacksToPackingGroup: (groupId: string, sackIds: string[]): Promise<ApiResponse<PackingGroupSummary>> =>
    apiClient.post<ApiResponse<PackingGroupSummary>>(`/shipping/packing-groups/${groupId}/sacks`, { sackIds }).then((r) => r.data),

  /** "Partiye Al" → havuz: seçili çuvalların parti bağı (ve ambalaj no) düşer, cari kalır. */
  removeSacksFromPackingGroup: (sackIds: string[]): Promise<ApiResponse<{ count: number }>> =>
    apiClient.post<ApiResponse<{ count: number }>>('/shipping/packing-groups/remove-sacks', { sackIds }).then((r) => r.data),

  /** Partinin havuzdaki TÜM çuvallarını çıkar — kapsam SUNUCUDA (`:id`), gövde yalnız hedef. */
  releasePackingGroupSacks: (
    groupId: string,
    target: 'CUSTOMER' | 'GENERAL',
  ): Promise<ApiResponse<{ released: number; skippedPlanned: number; target: 'CUSTOMER' | 'GENERAL' }>> =>
    apiClient
      .post<ApiResponse<{ released: number; skippedPlanned: number; target: 'CUSTOMER' | 'GENERAL' }>>(
        `/shipping/packing-groups/${groupId}/release`,
        { target },
      )
      .then((r) => r.data),

  /** Hiç çuvalı olmamış partiyi sil — `shipping:packing-lot` ister (sunucu 403/409 ile de korur). */
  deletePackingGroup: (groupId: string): Promise<ApiResponse<{ id: string }>> =>
    apiClient.delete<ApiResponse<{ id: string }>>(`/shipping/packing-groups/${groupId}`).then((r) => r.data),

  /**
   * Partinin DEPODAKİ çuval id'leri — sunucudan cursor sonuna kadar (masaüstü
   * `fetchLotWarehouseSacks` ikizi): "Topları depoya çek" kapsamı ekrandaki liste değil.
   */
  fetchLotWarehouseSackIds: async (groupId: string): Promise<string[]> => {
    const ids: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 100; guard++) {
      const q = new URLSearchParams();
      q.set('filter[packingGroupId]', groupId);
      q.set('filter[scope]', 'POOL');
      q.set('limit', '500');
      if (cursor) q.set('cursor', cursor);
      const page: CursorPaginatedResponse<{ id: string }> = await apiClient
        .get<CursorPaginatedResponse<{ id: string }>>(`/shipping/sack-search?${q.toString()}`)
        .then((r) => r.data);
      ids.push(...page.data.map((s) => s.id));
      cursor = page.pagination.nextCursor;
      if (!cursor) break;
    }
    return ids;
  },

  /** Toplu dağıtma önizlemesi (yazma yok) — etkilenen her çuval ve top. Tavan 200 çuval. */
  previewDistributeSacks: (sackIds: string[]): Promise<ApiResponse<DistributePreview>> =>
    apiClient.post<ApiResponse<DistributePreview>>('/shipping/sacks/distribute/preview', { sackIds }).then((r) => r.data),

  // ── Çuval işlemleri (Dilim C) — masaüstü `sackHubService` ile AYNI uçlar ve gövdeler ──

  /**
   * Çuvalı dağıt: `rollIds` verilirse yalnız o toplar, boş gövde = TÜM içerik serbest depoya.
   * Çuval kaydı kalır. Gövde masaüstüyle aynı (boş dizi gönderilmez → "tümü" anlamına kaymaz).
   */
  distributeSack: (sackId: string, body?: { rollIds?: string[] }): Promise<ApiResponse<{ removedRolls: number; removedSwatches: number }>> =>
    apiClient
      .post<ApiResponse<{ removedRolls: number; removedSwatches: number }>>(`/shipping/sacks/${sackId}/distribute`, {
        ...(body?.rollIds?.length ? { rollIds: body.rollIds } : {}),
      })
      .then((r) => r.data),

  /** TOPLU dağıt — engelli (sevkiyata atanmış) çuval ATLANIR, sebebi `atlanan`da döner. Tavan 200. */
  distributeSacksBulk: (sackIds: string[]): Promise<ApiResponse<BulkDistributeResult>> =>
    apiClient.post<ApiResponse<BulkDistributeResult>>('/shipping/sacks/distribute/bulk', { sackIds }).then((r) => r.data),

  /** Seçili topları başka DEPO çuvalına taşı (sunucu müşteri eşleşmesi aramaz; iki çuval da depoda olmalı). */
  moveRollsToSack: (sackId: string, rollIds: string[], targetSackId: string): Promise<ApiResponse<{ moved: number }>> =>
    apiClient.post<ApiResponse<{ moved: number }>>(`/shipping/sacks/${sackId}/move-rolls`, { rollIds, targetSackId }).then((r) => r.data),

  /**
   * "Seçilenlerden Yeni Çuval" — tek atomik uç (çuval aç + taşı + iki tartıyı sıfırla). Kaynakta en az
   * bir top kalmalı. Yeni çuval kaynağın carisini devralır, PARTİSİZ doğar (sunucu kuralı).
   * ⚠️ Uç `clientToken` almaz (masaüstü de göndermez) — idempotency sunucuda yok.
   */
  splitSack: (sackId: string, rollIds: string[]): Promise<ApiResponse<{ sackId: string; sackNo: string; moved: number }>> =>
    apiClient
      .post<ApiResponse<{ sackId: string; sackNo: string; moved: number }>>(`/shipping/sacks/${sackId}/split`, { rollIds })
      .then((r) => r.data),

  /**
   * Depodaki çuvalın carisini değiştir. Şema `.strict()`: İKİ alan da AÇIKÇA gönderilir
   * (`customerId: null` = müşterisiz genel stok; alanı unutmak sunucuda "kaldır" değil 400'dür).
   */
  reassignSackCustomer: (sackId: string, body: { customerId: string | null; branchId: string | null }): Promise<ApiResponse<SackReassignResult>> =>
    apiClient
      .post<ApiResponse<SackReassignResult>>(`/shipping/sacks/${sackId}/customer`, { customerId: body.customerId, branchId: body.branchId })
      .then((r) => r.data),

  /** Etkin iz kataloğu (çuval etiketleri). */
  listSackTags: (): Promise<ApiResponse<PoolSackTag[]>> =>
    apiClient.get<ApiResponse<PoolSackTag[]>>('/shipping/sacks/tags').then((r) => r.data),

  /** TOPLU iz bırak/kaldır — sonuç PARÇALI (`skipped`), 409 atılmaz. Gövdeyi `buildBulkTagPayload` kurar. */
  bulkSackTags: (body: { sackIds: string[]; add?: string[]; remove?: string[]; removeAll?: boolean }): Promise<ApiResponse<BulkTagResult>> =>
    apiClient.post<ApiResponse<BulkTagResult>>('/shipping/sacks/tags/bulk', body).then((r) => r.data),

  /** Tek çuvalın içeriği (top başına kalite dahil) — açık çuval satırı ve içerik uyarısı için. */
  getSackContents: (sackId: string): Promise<ApiResponse<SackContentsLite>> =>
    apiClient.get<ApiResponse<SackContentsLite>>(`/shipping/sacks/${sackId}/contents`).then((r) => r.data),

  /** Aynı uç, tam başlık + içerik (müşterisiz çuval ekranı: `/pool/sacks` cari UUID'i ister). */
  getSackDetail: (sackId: string): Promise<ApiResponse<SackDetail>> =>
    apiClient.get<ApiResponse<SackDetail>>(`/shipping/sacks/${sackId}/contents`).then((r) => r.data),

  /** Top aktarma HEDEFLERİ: depodaki (POOL) çuvallar, sunucu araması, en yeni üstte (masaüstü `MoveRollsDialog`). */
  searchPoolSackTargets: (search: string): Promise<CursorPaginatedResponse<SackTargetRow>> => {
    const q = new URLSearchParams();
    q.set('filter[scope]', 'POOL');
    q.set('limit', '20');
    q.set('sortBy', 'createdAt');
    q.set('sortOrder', 'desc');
    if (search.trim()) q.set('search', search.trim());
    return apiClient.get<CursorPaginatedResponse<SackTargetRow>>(`/shipping/sack-search?${q.toString()}`).then((r) => r.data);
  },

  /** "Tüm Çuvallar" listesi — sorguyu `buildSackSearchQuery` kurar (süzme/sıralama/cursor SUNUCUDA). */
  searchSacks: (query: URLSearchParams): Promise<CursorPaginatedResponse<SackSearchRow>> =>
    apiClient.get<CursorPaginatedResponse<SackSearchRow>>(`/shipping/sack-search?${query.toString()}`).then((r) => r.data),

  /** Carinin sevk edilmemiş TARTISIZ çuvalları (özet kutusunun listesi) — süzme SUNUCUDA. */
  listUnweighedSacks: (customerId: string): Promise<CursorPaginatedResponse<UnweighedSackRow>> => {
    const q = new URLSearchParams();
    q.set('filter[customerId]', customerId);
    q.set('filter[weighed]', 'false');
    q.set('filter[scope]', 'POOL');
    q.set('limit', '200');
    return apiClient.get<CursorPaginatedResponse<UnweighedSackRow>>(`/shipping/sack-search?${q.toString()}`).then((r) => r.data);
  },

  // ── Kartela stoğu (seçerek-ekle picker'ını besler) ──
  listKartelaStock: (search?: string): Promise<ApiResponse<KartelaStockGroup[]>> =>
    apiClient
      .get<ApiResponse<KartelaStockGroup[]>>(
        `/kartela/stock${search ? `?search=${encodeURIComponent(search)}` : ''}`,
      )
      .then((r) => r.data),

  // =========================================================================
  // SEVKİYAT — havuzdan çuval seçerek kur + yaşam döngüsü
  // =========================================================================

  /** Havuzdaki çuvallardan yeni sevkiyat kur. Sevk onayı kapalıyken backend doğrudan
   *  sevk eder (dispatched=true); açıkken PLANNED kalır. Müşteri zorunlu; plaka/şoför/
   *  taşıyıcı opsiyonel (doğrudan sevkte irsaliyeye geçer). */
  createShipmentFromSacks: (body: {
    sackIds: string[];
    customerId: string;
    branchId?: string | null;
    orderIds?: string[];
    destination?: ShipmentDestination;
    /** Yalnız operatör ilk-seçimde açıkça seçtiyse — sunucu karta yalnız o zaman yazar. */
    destinationChosen?: true;
    procedureCode?: string | null;
    plateNumber?: string | null;
    driverName?: string | null;
    carrier?: string | null;
    /** İdempotency — deneme başına bir üretilir, retry aynı token'la (backend replay). */
    clientToken?: string;
    /** Siparişsiz sevk NİYETİ (masaüstü "Siparişsiz devam et" ile aynı alan) — yalnız `true` anlamlı. */
    orderless?: true;
  }): Promise<ApiResponse<CreatedShipment>> =>
    apiClient.post<ApiResponse<CreatedShipment>>('/shipping/shipments', body).then((r) => r.data),

  /** Araca yüklenen gerçek çuval adedi beyanı — sevkiyat KURULDUKTAN sonra ayrı uçla (masaüstü emsali). */
  setManualSackCount: (id: string, manualSackCount: number | null): Promise<ApiResponse<unknown>> =>
    apiClient
      .post<ApiResponse<unknown>>(`/shipping/shipments/${id}/manual-sack-count`, { manualSackCount })
      .then((r) => r.data),

  /** Carinin AÇIK siparişleri (sevkiyat kurma seçicisi) — arama SUNUCUDA (`take` kesmesi istemcide yalan üretir). */
  listOpenOrders: (params: { customerId: string; branchId?: string | null; search?: string }): Promise<ApiResponse<OpenOrder[]>> => {
    const q = new URLSearchParams();
    q.set('customerId', params.customerId);
    if (params.branchId) q.set('branchId', params.branchId);
    if (params.search?.trim()) q.set('search', params.search.trim());
    return apiClient.get<ApiResponse<OpenOrder[]>>(`/shipping/open-orders?${q.toString()}`).then((r) => r.data);
  },

  /** Çuval içerik uyuşmazlığı (salt-okunur, ENGELLEMEZ) — sackId → sinyaller; boş çuval dönmez. Tavan 200. */
  checkSackMismatches: (sackIds: string[]): Promise<Record<string, SackMismatchSignal[]>> =>
    apiClient
      .post<ApiResponse<Record<string, SackMismatchSignal[]>>>('/shipping/sacks/mismatch-check', { sackIds })
      .then((r) => r.data.data ?? {}),

  /** Sevkiyat kurulum önizlemesi (salt-okunur) — karşılanan sipariş satırları + fazlalık. */
  previewCreateShipment: (body: {
    sackIds: string[];
    customerId?: string | null;
    branchId?: string | null;
    orderIds?: string[];
  }): Promise<ApiResponse<ShipmentPreview>> =>
    apiClient
      .post<ApiResponse<ShipmentPreview>>('/shipping/shipments/preview', body)
      .then((r) => r.data),

  /** PLANNED sevkiyata havuzdan çuval ekle. */
  addSacksToShipment: (id: string, sackIds: string[]): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/shipments/${id}/add-sacks`, { sackIds }).then((r) => r.data),

  /** PLANNED sevkiyattan çuval çıkar → depoya döner (mühür YOK; her an düzenlenebilir). */
  removeSackFromShipment: (id: string, sackId: string): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/shipments/${id}/remove-sack`, { sackId }).then((r) => r.data),

  // Saha #19: yurtiçi/yurtdışı kapsamı değiştir (PLANNED).
  setDestination: (id: string, destination: ShipmentDestination): Promise<ApiResponse<unknown>> =>
    apiClient
      .post<ApiResponse<unknown>>(`/shipping/shipments/${id}/destination`, { destination })
      .then((r) => r.data),

  // Saha #21: prosedür/ihracat kodu güncelle (boş = temizle).
  setProcedureCode: (id: string, procedureCode: string | null): Promise<ApiResponse<unknown>> =>
    apiClient
      .post<ApiResponse<unknown>>(`/shipping/shipments/${id}/procedure-code`, { procedureCode })
      .then((r) => r.data),

  getShipment: (id: string): Promise<ApiResponse<ShipmentDetail>> =>
    apiClient.get<ApiResponse<ShipmentDetail>>(`/shipping/shipments/${id}`).then((r) => r.data),

  listShipments: (params?: { status?: ShipmentStatus; customerId?: string }): Promise<ApiResponse<ShipmentListItem[]>> => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.customerId) q.set('customerId', params.customerId);
    const qs = q.toString();
    return apiClient.get<ApiResponse<ShipmentListItem[]>>(`/shipping/shipments${qs ? '?' + qs : ''}`).then((r) => r.data);
  },

  // Sayfalı (cursor) liste — FlashList sonsuz kaydırma. Geçmiş ekranı bunu kullanır.
  listShipmentsCursor: (params: {
    status?: ShipmentStatus;
    customerId?: string;
    cursor?: string | null;
    limit?: number;
  }): Promise<CursorPaginatedResponse<ShipmentListItem>> => {
    const q = new URLSearchParams();
    q.set('mode', 'cursor');
    q.set('limit', String(params.limit ?? 20));
    if (params.cursor) q.set('cursor', params.cursor);
    if (params.status) q.set('status', params.status);
    if (params.customerId) q.set('customerId', params.customerId);
    return apiClient
      .get<CursorPaginatedResponse<ShipmentListItem>>(`/shipping/shipments?${q.toString()}`)
      .then((r) => r.data);
  },

  // Sevk Kapısı board'u — HAFİF + cursor sayfalı + sunucu-aramalı (FlashList).
  // Yalnız PLANNED (sevk bekleyen) sevkiyatları döner.
  listSackStoreBoard: (params: {
    search?: string;
    cursor?: string | null;
    limit?: number;
  }): Promise<CursorPaginatedResponse<SackStoreShipmentLite>> => {
    const q = new URLSearchParams();
    q.set('limit', String(params.limit ?? 30));
    if (params.search) q.set('search', params.search);
    if (params.cursor) q.set('cursor', params.cursor);
    return apiClient
      .get<CursorPaginatedResponse<SackStoreShipmentLite>>(`/shipping/sack-store/board?${q.toString()}`)
      .then((r) => r.data);
  },

  // Tek sevkiyatın çuval+rulo dökümü (içerik modalı) — karta tıklayınca lazy.
  getShipmentSackContents: (id: string): Promise<ApiResponse<ShipmentSackContents>> =>
    apiClient
      .get<ApiResponse<ShipmentSackContents>>(`/shipping/shipments/${id}/sack-contents`)
      .then((r) => r.data),

  dispatch: (
    id: string,
    data: { plateNumber?: string | null; driverName?: string | null; carrier?: string | null },
  ): Promise<ApiResponse<unknown>> =>
    apiClient.post<ApiResponse<unknown>>(`/shipping/shipments/${id}/dispatch`, data).then((r) => r.data),

  cancelPreview: (id: string): Promise<ApiResponse<ShipmentCancelPreview>> =>
    apiClient.get<ApiResponse<ShipmentCancelPreview>>(`/shipping/shipments/${id}/cancel-preview`).then((r) => r.data),

  cancel: (id: string): Promise<ApiResponse<{ shipmentId: string; freedSacks: number }>> =>
    apiClient
      .post<ApiResponse<{ shipmentId: string; freedSacks: number }>>(`/shipping/shipments/${id}/cancel`, {})
      .then((r) => r.data),

  // Saha #3: top yerini bul — barkod tam eşleşme (çuval + sevkiyat + statü).
  locateRoll: (barcode: string): Promise<ApiResponse<LocatedRoll>> =>
    apiClient
      .get<ApiResponse<LocatedRoll>>(`/shipping/locate-roll?barcode=${encodeURIComponent(barcode)}`)
      .then((r) => r.data),
};
