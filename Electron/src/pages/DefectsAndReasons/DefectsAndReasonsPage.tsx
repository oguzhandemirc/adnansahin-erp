import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell } from "@/components/layout/PageShell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { useAuthStore } from "@/store/auth";
import { DefectTypesPage } from "@/pages/DefectTypes/DefectTypesPage";
import { ReasonPresetsPage } from "@/pages/ReasonPresets/ReasonPresetsPage";
import {
  DEFECTS_AND_REASONS_TABS,
  DEFECTS_AND_REASONS_TITLE,
  entryTarget,
  tabOfPath,
  visibleTabs,
  type DefectsAndReasonsTabKey,
} from "./tabs-config";

/**
 * Hatalar ve Sebepler — tek başlık, iki sekme (Etiketler sayfasının kalıbı).
 * Sekme adresle taşınır (`tabs-config.ts` → sekme = yol): sekme değişimi
 * geçmişe adım EKLER, böylece geri/ileri sekmeler arasında gezer. Alt sayfalar
 * `hideHeader` ile kendi başlıklarını basmaz; Yeni/Yenile düğmeleri başlığa
 * portal'lanır. Radix yalnız etkin sekmeyi bağlar — öteki sekmenin sorgusu
 * (ve izni olmayan uçlara isteği) hiç atılmaz.
 */
export function DefectsAndReasonsPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useRoleAccess();
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);

  const tabs = visibleTabs(hasPermission);
  // Route kapısı etkin sekmenin iznini zaten aradı; burada yalnız yol çözülür.
  const active = tabOfPath(pathname) ?? DEFECTS_AND_REASONS_TABS[0]!;

  const changeTab = (key: string) => {
    const next = tabs.find((t) => t.key === (key as DefectsAndReasonsTabKey));
    if (next && next.key !== active.key) void navigate(next.path);
  };

  return (
    <PageShell>
      <PageHeader
        title={DEFECTS_AND_REASONS_TITLE}
        // Sekme yolları paletin "Sayfa İçi" bölümünde — kırıntı Tanımlar'a elle bağlanır.
        parent={{ label: "Tanımlar", to: "/definitions" }}
        actions={<div ref={setActionsEl} className="flex items-center gap-2" />}
      />
      <Tabs value={active.key} onValueChange={changeTab} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-4 mt-4 w-fit md:mx-6">
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key} className="gap-1.5">
              <t.icon className="size-4" />
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((t) => (
          <TabsContent
            key={t.key}
            value={t.key}
            className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <p className="px-4 pt-3 text-sm text-muted-foreground md:px-6">{t.description}</p>
            <div className="min-h-0 flex-1">
              {t.key === "defects" ? (
                <DefectTypesPage hideHeader actionsPortal={actionsEl} />
              ) : (
                <ReasonPresetsPage hideHeader actionsPortal={actionsEl} />
              )}
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </PageShell>
  );
}

/**
 * Karo/palet girişi (`/definitions/defects-and-reasons`): izni olan İLK sekmeye
 * yönlendirir, hiçbirine izin yoksa `/forbidden`. Yeni ekran DEĞİLDİR — kendi
 * izni yoktur, hedef route'ların kapıları geçerlidir.
 */
export function DefectsAndReasonsEntry() {
  const { hasPermission } = useRoleAccess();
  // Oturum henüz yüklenmediyse izin listesi boştur — erken karar /forbidden'a atardı.
  const isHydrated = useAuthStore((s) => s.isHydrated);
  if (!isHydrated) return null;
  return <Navigate to={entryTarget(hasPermission)} replace />;
}
