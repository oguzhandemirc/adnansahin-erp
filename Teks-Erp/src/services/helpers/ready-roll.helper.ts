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

/**
 * "Topun kalitesi şu rollerden biri mi" — Prisma where (TEK kaynak). Sevke hazır yüklemi ve
 * iş emri "Çıkan Toplar" kalite süzgeci bunu çağırır; kalitesiz top (kod boş) = 1. kalite.
 * `codes` = bu rollerin katalog kodları (pasif dahil; FK'sız eski toplar için).
 */
export function qualityRolesWhere(roles: QualityGradeRole[], codes: string[]): Prisma.RollWhereInput {
  const grade: Prisma.RollWhereInput[] = [{ qualityGradeRef: { role: { in: roles } } }];
  if (roles.includes(QualityGradeRole.FIRST)) {
    // Kalitesi yazılmamış top = 1. kalite (bugünkü davranış).
    grade.push({ qualityGradeId: null, qualityGrade: null }, { qualityGradeId: null, qualityGrade: "" });
  }
  if (codes.length > 0) grade.push({ qualityGradeId: null, qualityGrade: { in: codes } });
  return { OR: grade };
}

/**
 * Kalite KODUNUN rolü — bellek-içi ikiz (`qualityRolesWhere` ile aynı kural): boş kod = 1. kalite,
 * katalogda rolsüz/bilinmeyen kod = null (hiçbir rol kapsamına girmez).
 */
export function gradeRoleOf(
  code: string | null | undefined,
  roles: { roleOf(code: string | null | undefined): QualityGradeRole | null },
): QualityGradeRole | null {
  if (!code) return QualityGradeRole.FIRST;
  return roles.roleOf(code);
}

/**
 * İş emri üretim başlığının KALİTE KAPSAMI (2026-12-03): sayı/metre yalnız sevke hazır
 * rollerden (ayar kapalı → 1. kalite; açık → 1. + 2. kalite). Fire hiçbir zaman.
 * Canlı başlık ve kapanış künyesi başlığı AYNI fonksiyonla sayılır — karşılaştırma elma-elma.
 */
export function readyScopeTotals(
  rows: { qualityGrade: string | null; qtyM: number }[],
  includeSecond: boolean,
  roles: { roleOf(code: string | null | undefined): QualityGradeRole | null },
): { includeSecond: boolean; count: number; meters: number } {
  const counted = readyRoles(includeSecond);
  let count = 0;
  let meters = 0;
  for (const r of rows) {
    const role = gradeRoleOf(r.qualityGrade, roles);
    if (role && counted.includes(role)) {
      count += 1;
      meters += r.qtyM;
    }
  }
  return { includeSecond, count, meters: Math.round(meters * 1000) / 1000 };
}

/** Sevke hazır top — Prisma where (liste yükleyicisi · sekme süzgeci · kapsama aynı koşulu kullanır). */
export function readyRollWhere(p: ReadyPolicy): Prisma.RollWhereInput {
  const statuses = p.includeSecond ? [RollStatus.WAREHOUSE, RollStatus.A1_STOCK] : [RollStatus.WAREHOUSE];
  return { AND: [{ status: { in: statuses } }, qualityRolesWhere(readyRoles(p.includeSecond), p.codes)] };
}
