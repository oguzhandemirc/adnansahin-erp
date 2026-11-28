// Makine Karnesi — servis tipleri + sayfanın SAF mantığı (sıralama, "—" biçimi, kırılım özeti).
// Backend `source-machine-quality.report.service` ile birebir (2026-11-28).

import { reportsClient } from "../_services/reportsClient";
import type { ReportDateParams } from "../_services/types";

export type SourceMachineRowKind = "MACHINE" | "UNSPECIFIED" | "UNKNOWN";

export interface SourceMachineDefectCount {
  defectTypeId: string | null;
  ad: string;
  adet: number;
}

export interface SourceMachineRow {
  kind: SourceMachineRowKind;
  machineId: string | null;
  machineCode: string | null;
  ad: string;
  aktif: boolean | null;
  /** `UNKNOWN` satırda `null` — o satırın kendi ham top kohortu yok. */
  hamTop: number | null;
  girisMetre: number | null;
  hataliTop: number;
  hataAdedi: number;
  hataOrani: number | null;
  hataTipleri: SourceMachineDefectCount[];
  /** KK1 gözlemi — `UNKNOWN` satırda `null`. */
  kk1SorunluTop: number | null;
  kk1SorunAdedi: number | null;
  kk1SorunOrani: number | null;
  kk1SorunKirilimi: SourceMachineDefectCount[];
  /** Son sorun anları (ISO, 2026-11-29 eki — Operasyon "Makine Hataları"); 2.14.0 sunucusu göndermez. */
  sonKk1SorunAt?: string | null;
  sonHataAt?: string | null;
  sonSorunAt?: string | null;
}

export interface SourceMachineSummary {
  hamTop: number;
  girisMetre: number;
  hataliTop: number;
  hataAdedi: number;
  hataOrani: number | null;
  kk1SorunluTop: number;
  kk1SorunAdedi: number;
  kk1SorunOrani: number | null;
}

export interface SourceMachineReport {
  satirlar: SourceMachineRow[];
  ozet: SourceMachineSummary;
}

export type SourceMachineParams = ReportDateParams & { sourceMachineId?: string };

export const sourceMachineReportApi = {
  get: (p: SourceMachineParams) => reportsClient.get<SourceMachineReport>("quality/source-machine", p),
};

/** Makinesiz satırların açıklaması — ipucu ve çıktı notu TEK metinden. */
export const ROW_KIND_NOTES: Record<Exclude<SourceMachineRowKind, "MACHINE">, string> = {
  UNSPECIFIED: "KK1'de makinesi girilmemiş ham toplar.",
  UNKNOWN: "Fasonda birden çok makinenin kumaşı birleştiği için makineye atfedilemeyen hatalar. Bu satırın kendi topu yoktur.",
};

const KIND_ORDER: Record<SourceMachineRowKind, number> = { MACHINE: 0, UNSPECIFIED: 1, UNKNOWN: 2 };
const nameCollator = new Intl.Collator("tr-TR", { numeric: true, sensitivity: "base" });

/** Makineler ada göre (sayısal: "Tezgâh 2" < "Tezgâh 10"), en altta Belirtilmemiş, sonra Makinesi bilinmiyor. */
export function orderSourceMachineRows(rows: readonly SourceMachineRow[]): SourceMachineRow[] {
  return [...rows].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || nameCollator.compare(a.ad, b.ad));
}

/**
 * Dönem BOŞ mu: KK1'den giren ham top yok ve hiçbir satırda hata/gözlem yok. Sunucu havuzdaki makineleri
 * sıfır satırıyla da döndürür; boş dönemde tablo sıfır dolu satırlar yerine boş durum metnini gösterir.
 */
export function isEmptySourceMachineReport(r: Pick<SourceMachineReport, "satirlar" | "ozet">): boolean {
  return r.ozet.hamTop === 0 && r.satirlar.every((s) => s.hataAdedi === 0 && (s.kk1SorunAdedi ?? 0) === 0);
}

/** Özet kartı alt satırı: "27,4% · 41 sorun işareti"; oran yoksa yalnız adet, adet de 0 ise satır basılmaz. */
export function summaryHint(rateText: string | null, count: number, countText: string): string | undefined {
  if (rateText === null) return count > 0 ? countText : undefined;
  return `${rateText} · ${countText}`;
}

export const isMachineRow = (r: Pick<SourceMachineRow, "kind">): boolean => r.kind === "MACHINE";

/** Kırılım adet azalan + ad; aynı sırayı özet ve tam liste paylaşır. */
function sortedDefects(list: readonly SourceMachineDefectCount[]): SourceMachineDefectCount[] {
  return [...list].sort((a, b) => b.adet - a.adet || nameCollator.compare(a.ad, b.ad));
}

/**
 * Hücre özeti: en sık `n` tip "Ad (adet)" ile, kalan tip sayısı "+k". Boş kırılım "—".
 * Ör. `Delik (4) · Leke (2) +1`.
 */
export function topDefectsSummary(list: readonly SourceMachineDefectCount[] | null | undefined, n = 2): string {
  if (!list || list.length === 0) return "—";
  const s = sortedDefects(list);
  const head = s.slice(0, n).map((d) => `${d.ad} (${d.adet})`).join(" · ");
  return s.length > n ? `${head} +${s.length - n}` : head;
}

/** İpucu / çıktı için tam liste: "Delik: 4, Leke: 2, Kaçık: 1"; boşsa "—". */
export function fullDefectList(list: readonly SourceMachineDefectCount[] | null | undefined): string {
  if (!list || list.length === 0) return "—";
  return sortedDefects(list).map((d) => `${d.ad}: ${d.adet}`).join(", ");
}

/** Satır etiketi: pasif makineye "(pasif)" eklenir (geçmişi yine görünür). */
export function rowLabel(r: Pick<SourceMachineRow, "kind" | "ad" | "aktif">): string {
  if (r.kind !== "MACHINE") return r.ad;
  return `${r.ad}${r.aktif === false ? " (pasif)" : ""}`;
}
