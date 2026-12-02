// Detay başlığındaki "N yetki" bayat kalmasın (2026-12-02: kayıt 66 yazdı, başlık 65 dedi).
import { describe, expect, it } from "vitest";
import type { AdminUserListItem } from "@/services/adminUserService";
import { resolveDetailUser } from "./detail-user";

const user = (count: number): AdminUserListItem => ({
  id: "u1",
  username: "eda",
  fullName: "Eda",
  isActive: true,
  createdAt: "",
  _count: { permissions: count },
});

describe("resolveDetailUser", () => {
  it("canlı listedeki satırı döner (kayıttan sonra tazelenmiş sayı)", () => {
    expect(resolveDetailUser([user(66)], user(65))?._count.permissions).toBe(66);
  });
  it("liste kullanıcıyı içermiyorsa ya da yoksa tıklanan kopya döner", () => {
    expect(resolveDetailUser([], user(3))?._count.permissions).toBe(3);
    expect(resolveDetailUser(undefined, user(3))?._count.permissions).toBe(3);
  });
  it("seçili kullanıcı yoksa null", () => {
    expect(resolveDetailUser([user(1)], null)).toBeNull();
  });
});
