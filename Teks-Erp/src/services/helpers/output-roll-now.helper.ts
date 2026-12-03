// =============================================================================
// ÇIKAN TOP "ŞU AN" — topun GÜNCEL durumundan (durum tablosu) tek cümle
// =============================================================================
// İş emri "Çıkan Toplar" listesinin canlı sütunu. Kaynak YALNIZ topun bugünkü
// kolonları ve durum ilişkileridir (status · shipment · returns · children ·
// cancelledAt/cancelReason); olay geçmişinden (audit/SystemLog) türetilmez —
// böylece "sevk → geri al → yeniden sevk" sonrası eski olay ("iptal edildi")
// takılı kalmaz: top bugün neredeyse o yazılır.
//
// İKİZ: `nowKeyWhere` (Prisma süzgeci) ile `nowKeyOf` (bellek) AYNI kuralı söyler;
// biri değişirse öteki de değişir (bekçi: test_wo_cikan_toplar §filtre-ikiz).
// =============================================================================
import { Prisma, RollStatus } from "@prisma/client";
import { factoryDateTr } from "../../constants/time";

export const OUTPUT_NOW_KEYS = [
  "DEPODA",
  "SEVKIYATTA",
  "SEVK_EDILDI",
  "IADE",
  "FASONDA",
  "KESILDI",
  "DUSULDU",
  "FIRE",
  "KARTELA",
  "DIGER",
] as const;
export type OutputNowKey = (typeof OUTPUT_NOW_KEYS)[number];

/** Rafta duran (stok kümesi) statüler — sevkiyata bağlı değilse "Depoda". */
const SHELF: RollStatus[] = [RollStatus.WAREHOUSE, RollStatus.A1_STOCK, RollStatus.STOCK];
const KARTELA: RollStatus[] = [RollStatus.AT_KARTELA, RollStatus.KARTELA_CONSUMED];
const NAMED: RollStatus[] = [
  ...SHELF,
  ...KARTELA,
  RollStatus.SHIPPED,
  RollStatus.AT_SUBCONTRACTOR,
  RollStatus.TAMBUR_CONSUMED,
  RollStatus.CANCELLED,
  RollStatus.SCRAP,
];
const ACTIVE_RETURN: Prisma.RollReturnWhereInput = { cancelledAt: null };

/** Şu an anahtarı → Prisma süzgeci (`nowKeyOf` ikizi). */
export function nowKeyWhere(key: OutputNowKey): Prisma.RollWhereInput {
  switch (key) {
    case "SEVK_EDILDI":
      return { status: RollStatus.SHIPPED };
    case "SEVKIYATTA":
      return { status: { in: SHELF }, shipmentId: { not: null } };
    case "IADE":
      return { status: { in: SHELF }, shipmentId: null, returns: { some: ACTIVE_RETURN } };
    case "DEPODA":
      return { status: { in: SHELF }, shipmentId: null, returns: { none: ACTIVE_RETURN } };
    case "FASONDA":
      return { status: RollStatus.AT_SUBCONTRACTOR };
    case "KESILDI":
      return { status: RollStatus.TAMBUR_CONSUMED };
    case "DUSULDU":
      return { status: RollStatus.CANCELLED };
    case "FIRE":
      return { status: RollStatus.SCRAP };
    case "KARTELA":
      return { status: { in: KARTELA } };
    case "DIGER":
      return { status: { notIn: NAMED } };
  }
}

/** `nowKeyOf`/`describeNow`un okuduğu satır — servis bu alanları `select` eder. */
export interface NowRow {
  status: RollStatus;
  shipmentId: string | null;
  shipment: { shipmentNo: string; status: string } | null;
  directShipment: { shipmentNo: string } | null;
  hasActiveReturn: boolean;
  cancelledAt: Date | null;
  cancelReason: string | null;
  /** Bu toptan kesimle doğan (iptal edilmemiş) çocukların barkodları. */
  childBarcodes: (string | null)[];
  currentQty: number;
  /**
   * Aktif çuval üyeliği — durum kolonu `Roll.sackId` (audit değil). Depodaki top
   * çuvaldaysa cümle "Çuvalda · <çuval no>[ · <müşteri>]" olur.
   */
  sack?: { sackNo: string; customer: { name: string } | null } | null;
}

function sackText(sack: NonNullable<NowRow["sack"]>): string {
  return sack.customer ? `Çuvalda · ${sack.sackNo} · ${sack.customer.name}` : `Çuvalda · ${sack.sackNo}`;
}

export function nowKeyOf(r: Pick<NowRow, "status" | "shipmentId" | "hasActiveReturn">): OutputNowKey {
  if (r.status === RollStatus.SHIPPED) return "SEVK_EDILDI";
  if (SHELF.includes(r.status)) {
    if (r.shipmentId) return "SEVKIYATTA";
    return r.hasActiveReturn ? "IADE" : "DEPODA";
  }
  if (r.status === RollStatus.AT_SUBCONTRACTOR) return "FASONDA";
  if (r.status === RollStatus.TAMBUR_CONSUMED) return "KESILDI";
  if (r.status === RollStatus.CANCELLED) return "DUSULDU";
  if (r.status === RollStatus.SCRAP) return "FIRE";
  if (KARTELA.includes(r.status)) return "KARTELA";
  return "DIGER";
}

/**
 * İstasyonda DURMAYAN topun kısa konum etiketi (parti şeridi "Konum" sütunu + konum özeti).
 * Eskiden şerit yalnız WAREHOUSE/STOCK'u tanıyor, gerisine "—" basıyordu: sevk edilen top
 * "—", 2. kalite/fire/kartela/iadeli top da "—" görünüyordu (2026-12-03 kök neden).
 * Kaynak topun güncel durumu — olay geçmişi değil; sevk geri alınıp yeniden sevk edilen
 * top bugün neredeyse o yazılır.
 */
export function nowShortLabel(r: Pick<NowRow, "status" | "shipmentId" | "hasActiveReturn">): string {
  const key = nowKeyOf(r);
  switch (key) {
    case "DEPODA":
      return r.status === RollStatus.STOCK ? "Stok" : "Depo";
    case "SEVKIYATTA":
      return "Sevkiyatta";
    case "SEVK_EDILDI":
      return "Sevk edildi";
    case "IADE":
      return "İade · Depo";
    case "FASONDA":
      return "Fasonda";
    case "KESILDI":
      return "Kesildi";
    case "DUSULDU":
      return "Stoktan düşüldü";
    case "FIRE":
      return "Fire";
    case "KARTELA":
    case "DIGER":
      return OTHER_LABEL[r.status] ?? (key === "KARTELA" ? "Kartelada" : r.status);
  }
}

const OTHER_LABEL: Partial<Record<RollStatus, string>> = {
  IN_PRODUCTION: "Üretimde",
  SUBCONTRACTOR_CONSUMED: "Fasonda tüketildi",
  RETURNED_FROM_SUBCONTRACTOR: "Fasondan döndü",
  KARTELA_CONSUMED: "Kartelada tüketildi",
};

const fmtNum = (n: number): string => (Math.round(n * 10) / 10).toLocaleString("tr-TR");
const fmtM = (n: number): string => `${fmtNum(n)} m`;
const fmtDay = factoryDateTr;

function cutText(barcodes: (string | null)[]): string {
  const named = barcodes.filter((b): b is string => !!b);
  const list = named.length > 0 ? ` (${named.join(", ")})` : "";
  return `Kesildi → ${barcodes.length} top${list}`;
}

function primaryText(r: NowRow, key: OutputNowKey): string {
  switch (key) {
    case "SEVK_EDILDI": {
      const no = r.shipment?.shipmentNo ?? r.directShipment?.shipmentNo;
      return no ? `Sevk edildi · ${no}` : "Sevk edildi";
    }
    case "SEVKIYATTA":
      return r.shipment ? `Sevkiyatta · ${r.shipment.shipmentNo}` : "Sevkiyatta";
    case "IADE":
      return "İade · Depoda";
    case "DEPODA":
      return r.sack ? sackText(r.sack) : "Depoda";
    case "FASONDA":
      return "Fasonda";
    case "KESILDI":
      return cutText(r.childBarcodes);
    case "DUSULDU":
    case "FIRE": {
      const head = key === "FIRE" ? "Fire" : "Stoktan düşüldü";
      const parts = [head];
      if (r.cancelledAt) parts.push(fmtDay(r.cancelledAt));
      if (r.cancelReason) parts.push(r.cancelReason);
      return parts.join(" · ");
    }
    case "KARTELA":
      return OTHER_LABEL[r.status] ?? "Kartelada";
    case "DIGER":
      return OTHER_LABEL[r.status] ?? r.status;
  }
}

export interface OutputNow {
  key: OutputNowKey;
  /** Ekrandaki tek cümle (değişiklik varsa en önemlisi). */
  label: string;
  /** Cümleye sığmayan ek değişiklik sayısı ("+N değişiklik"). */
  more: number;
  /** Tam liste — bugünkü durum + her değişiklik (baloncuk/geçmiş için). */
  details: string[];
}

/**
 * Şu an cümlesi. `exit` = donmuş çıkış kaydı (metre + kalite etiketi); kalite etiketi
 * yalnız DONMUŞ kaynak varsa (çıkış kolonu / künye) verilir — yoksa kalite değişikliği söylenmez (izi yok).
 */
export function describeNow(
  r: NowRow,
  exit: {
    qtyM: number;
    qualityLabel: string | null;
    currentQualityLabel: string | null;
    /** Donmuş çıkış eni (künye) ve bugünkü en (durum kolonu); biri yoksa söylenmez. */
    width?: number | null;
    currentWidth?: number | null;
  },
): OutputNow {
  const key = nowKeyOf(r);
  const primary = primaryText(r, key);
  const changes: string[] = [];
  const cut = key !== "KESILDI" && r.childBarcodes.length > 0;
  if (cut) changes.push(cutText(r.childBarcodes));
  if (exit.qualityLabel != null && exit.currentQualityLabel != null && exit.qualityLabel !== exit.currentQualityLabel) {
    changes.push(`Kalite: ${exit.qualityLabel} → ${exit.currentQualityLabel}`);
  }
  if (exit.width != null && exit.currentWidth != null && Math.abs(exit.width - exit.currentWidth) >= 0.05) {
    changes.push(`En: ${fmtNum(exit.width)} → ${fmtNum(exit.currentWidth)}`);
  }
  // Kesim metreyi zaten düşürür (cümlesi yukarıda); düşülen/kesilen topta metre sorusu yok.
  const qtyMatters = !cut && key !== "KESILDI" && key !== "DUSULDU";
  if (qtyMatters && Math.abs(r.currentQty - exit.qtyM) >= 0.05) {
    changes.push(`Metre: ${fmtM(r.currentQty)} (çıkışta ${fmtM(exit.qtyM)})`);
  }
  const details = [primary, ...changes];
  // Çuvalsız "Depoda" sıradan durumdur: tek değişiklik varsa cümle o değişikliğin kendisidir.
  // Çuvaldaki top için "Çuvalda · …" bilgisi öndedir (değişiklik "+N değişiklik"te).
  if (key === "DEPODA" && !r.sack && changes.length > 0) {
    return { key, label: changes[0]!, more: changes.length - 1, details };
  }
  return { key, label: primary, more: changes.length, details };
}
