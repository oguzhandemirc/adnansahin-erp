// =============================================================================
// "BU TOP SEVKE HAZIR SAYILIR MI?" — TEK KAYNAK (2026-12-03, kullanıcı kararı)
// =============================================================================
// Sipariş listesi "Nerede?" sütunu + "Sevke hazır" hızlı sekme süzgeci, yan panel,
// patron telefonu "Üretim" sütunu ve iş emri formu Kapsama "Depo" sütunu
// (`getCoverageForLines` · `getSpecAvailability`) ve Ürün Dengesi motoru "Depo" (`production-balance.service`
// → Açık Sipariş Karşılanma raporu, patron `acik-siparis-karsilama`, patron özeti) aynı soruyu sorar ve cevabı
// BURADAN alır. Süzgeç ile sayım aynı `readyRollWhere`den doğar; elle kopya yasak.
//
// Kural (ayar `order.readyIncludesSecondQuality`, varsayılan KAPALI):
//   • KAPALI → yalnız 1. kalite: durum WAREHOUSE ve kalite rolü FIRST, ya da
//     kalitesi hiç yazılmamış (eski / kaliteye bakılmamış top = 1. kalite sayılır).
//   • AÇIK   → 2. kalite (rol SECOND) da sayılır; durum WAREHOUSE ya da A1_STOCK.
//   • Fire (rol SCRAP) ve rolsüz kalite HİÇBİR durumda sayılmaz.
// ⚠️ Kovayı (targetStatus) role vekil yapma: bu fabrikada A1'in targetStatus'u
// WAREHOUSE'tur — A1 top WAREHOUSE durumunda yalnız kalite ROLÜYLE ayrışır
// (`quality-role.helper.ts` başlığı). Kod ("A1") koda gömülmez; rol katalogdan çözülür.
// Kalite iki alanda durabilir: canlı top FK taşır (`qualityGradeId` → rol ilişkiden),
// eski top yalnız KOD (`qualityGrade`) taşıyabilir → rol koddan (pasif satırlar dahil).
// =============================================================================
import { Prisma, QualityGradeRole, RollStatus } from "@prisma/client";
import prisma from "../../lib/prisma";
import { readOrderReadyIncludesSecondQuality } from "../system-setting.service";
import { loadQualityRoles } from "./quality-role.helper";

export interface ReadyPolicy {
  /** Ayar: 2. kalite de sevke hazır sayılır mı. */
  includeSecond: boolean;
  /** Sayılan rollerin katalog KODLARI (pasif dahil) — FK'sız eski toplar için. */
  codes: string[];
}

/** Sayılan roller — ayar açıksa 2. kalite eklenir; fire hiçbir zaman. */
export function readyRoles(includeSecond: boolean): QualityGradeRole[] {
  return includeSecond ? [QualityGradeRole.FIRST, QualityGradeRole.SECOND] : [QualityGradeRole.FIRST];
}

/** Ayar + kalite kataloğu — çağrı başına iki küçük sorgu (sayfa/İE sayısından bağımsız). */
export async function loadReadyPolicy(): Promise<ReadyPolicy> {
  const includeSecond = await readOrderReadyIncludesSecondQuality();
  const roles = await loadQualityRoles(prisma);
  return { includeSecond, codes: readyRoles(includeSecond).flatMap((r) => roles.codesOf(r)) };
}

/** Sevke hazır top — Prisma where (liste yükleyicisi · sekme süzgeci · kapsama aynı koşulu kullanır). */
export function readyRollWhere(p: ReadyPolicy): Prisma.RollWhereInput {
  const statuses = p.includeSecond ? [RollStatus.WAREHOUSE, RollStatus.A1_STOCK] : [RollStatus.WAREHOUSE];
  const grade: Prisma.RollWhereInput[] = [
    // Kalitesi yazılmamış top = 1. kalite (bugünkü davranış).
    { qualityGradeId: null, qualityGrade: null },
    { qualityGradeId: null, qualityGrade: "" },
    { qualityGradeRef: { role: { in: readyRoles(p.includeSecond) } } },
  ];
  if (p.codes.length > 0) grade.push({ qualityGradeId: null, qualityGrade: { in: p.codes } });
  return { AND: [{ status: { in: statuses } }, { OR: grade }] };
}
