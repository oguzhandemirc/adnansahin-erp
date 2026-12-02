import type { AdminUserListItem } from "@/services/adminUserService";

/**
 * Açık detay penceresinin kullanıcısı: tıklama anındaki satır kopyası yerine CANLI
 * listedeki satır (yetki sayısı vb. kayıttan sonra tazelensin). Liste henüz o
 * kullanıcıyı içermiyorsa (yeni açılmış hesap) kopya döner.
 */
export function resolveDetailUser(
  list: readonly AdminUserListItem[] | undefined,
  picked: AdminUserListItem | null,
): AdminUserListItem | null {
  if (!picked) return null;
  return list?.find((u) => u.id === picked.id) ?? picked;
}
