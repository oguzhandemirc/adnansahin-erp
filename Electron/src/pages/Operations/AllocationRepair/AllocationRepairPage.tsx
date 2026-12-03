import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell, PageBody } from "@/components/layout/PageShell";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoHint } from "@/components/ui/info-hint";
import { RefreshButton } from "@/components/RefreshButton";
import { allocationRepairService, type RepairableShipment } from "./service";
import { RepairPreviewDialog } from "./RepairPreviewDialog";
import { RepairCompareSheets } from "./RepairCompareSheets";
import { RepairSummary, RepairShipmentTable } from "./RepairTable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { MisallocatedTab, MISALLOCATED_QUERY_KEY } from "./MisallocatedTab";

/** Sayfanın route izniyle AYNI — ikinci sekme ayrı izin istemez (sunucu üç ucunda da bunu ister). */
const REPAIR_PERMISSION = "shipping:repair-allocation";

/**
 * SİPARİŞE YAZILAMAYAN SEVKİYATLAR — defter onarımı.
 *
 * NE İŞE YARAR: bir sevkiyat sevk edilirken çuvaldaki mal seçili sipariş
 * satırlarına yazılır. Bazen yazılamaz (sevk anında sipariş doluydu, sonradan
 * büyüdü, en/renk tutmadı) — mal çıkar, irsaliye basılır, ama sipariş defteri
 * o metrajı görmez ve sipariş "Açık" kalır. Planlamacı aynı malı yeniden
 * üretime verebilir. Bu ekran o sevkiyatları listeler ve TEK TEK onarır.
 *
 * ⚠️ ONARIM SESSİZ DEĞİLDİR: `setShipmentOrders` defteri yeniden kurar ve
 * irsaliyeyi v+1 olarak dondurur (eski sürüm tarihsel kayıt olarak kalır).
 * Bu yüzden ekran ayrı bir izin ister (`shipping:repair-allocation`) ve
 * onarımdan önce ne yazılacağını gösterir.
 *
 * ⚠️ "Onarılabilir" sütunu BUGÜNÜN verisiyle hesaplanır: 0 ise mal gerçekten
 * yazılamıyor demektir (sipariş dolu ya da spec tutmuyor) — düğme kapalıdır.
 *
 * ⚠️ NUMARALAR TIKLANABİLİR (2026-09-07): buradaki satırlar zaten gözden
 * kaçmış işlerdir; "bu sevkiyat neydi, o sipariş neydi" sorusu onarımdan ÖNCE
 * sorulur. Sipariş soldan, sevkiyat sağdan açılır ve ikisi aynı anda durur.
 *
 * İKİNCİ SEKME (2026-12-03): "Yanlış siparişe sayılan" — mal deftere yazılmış ama
 * BAŞKA siparişe (`MisallocatedTab`). Aynı izin; izin yoksa sekme hiç çizilmez.
 */
export function AllocationRepairPage() {
  const { hasPermission } = useRoleAccess();
  const canMisallocated = hasPermission(REPAIR_PERMISSION);
  // Storno/onarım uyarısındaki bağlantı ikinci sekmeyi açtırır (`state.tab`, 2026-12-03).
  const wantedTab = (useLocation().state as { tab?: string } | null)?.tab;
  const [tab, setTab] = useState<"unallocated" | "misallocated">(
    wantedTab === "misallocated" && canMisallocated ? "misallocated" : "unallocated",
  );
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);

  return (
    <PageShell>
      <PageHeader
        title="Sevk Tahsis Onarımı"
        titleExtra={
          <InfoHint text="Mal çıkmış ama sipariş defterine işlenmemiş ya da yanlış siparişe sayılmış sevkler." />
        }
        actions={
          <RefreshButton queryKey={tab === "misallocated" ? MISALLOCATED_QUERY_KEY : "allocation-repair"} />
        }
      />
      {/* p-6: PageBody varsayilan olarak dolgu TASIMAZ (bkz. PageShell basligi). */}
      <PageBody className="p-6" ref={setBodyEl}>
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="unallocated">Siparişe yazılamayan</TabsTrigger>
            {canMisallocated && <TabsTrigger value="misallocated">Yanlış siparişe sayılan</TabsTrigger>}
          </TabsList>
          <TabsContent value="unallocated">
            <UnallocatedSection />
          </TabsContent>
          {canMisallocated && (
            <TabsContent value="misallocated">
              <MisallocatedTab scrollRoot={bodyEl} />
            </TabsContent>
          )}
        </Tabs>
      </PageBody>
    </PageShell>
  );
}

/** İlk sekme — siparişe hiç yazılamamış sevkiyatlar (eski sayfa gövdesi, davranış aynı). */
function UnallocatedSection() {
  const qc = useQueryClient();
  const [onizleme, setOnizleme] = useState<RepairableShipment | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [shipmentId, setShipmentId] = useState<string | null>(null);

  const liste = useQuery({
    queryKey: ["allocation-repair"],
    queryFn: () => allocationRepairService.list(),
    staleTime: 30_000,
  });
  const satirlar = useMemo(() => liste.data?.data ?? [], [liste.data]);
  const onarilabilir = useMemo(() => satirlar.filter((s) => s.onarilabilirMetraj > 0.001), [satirlar]);
  const toplamBosluk = useMemo(() => satirlar.reduce((a, s) => a + s.bosluk, 0), [satirlar]);
  const toplamKazanc = useMemo(
    () => onarilabilir.reduce((a, s) => a + s.onarilabilirMetraj, 0),
    [onarilabilir],
  );

  const mut = useMutation({
    mutationFn: (id: string) => allocationRepairService.repair(id),
    onSuccess: (res) => {
      const kazanc = res.data?.kazanc ?? 0;
      if (kazanc > 0.001) toast.success(res.message ?? "Defter onarıldı");
      else toast.warning(res.message ?? "Yazılabilecek yeni metraj bulunamadı");
      // Onarım defteri değiştirir → üç yüzey de tazelenir. `void`: tazeleme
      // best-effort, başarısızlığı onarımı geri almaz.
      void qc.invalidateQueries({ queryKey: ["allocation-repair"] });
      void qc.invalidateQueries({ queryKey: ["shipments"] });
      void qc.invalidateQueries({ queryKey: ["orders"] });
      setOnizleme(null);
    },
  });

  return (
    <>
      {liste.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          <RepairSummary
            shipmentCount={satirlar.length}
            gap={toplamBosluk}
            repairableCount={onarilabilir.length}
            gain={toplamKazanc}
          />
          <RepairShipmentTable
            rows={satirlar}
            onSelect={setOnizleme}
            onOrder={setOrderId}
            onShipment={setShipmentId}
            busyId={mut.isPending ? (mut.variables as string | undefined) : undefined}
          />
        </div>
      )}

      <RepairPreviewDialog
        satir={onizleme}
        calisiyor={mut.isPending}
        onOpenChange={(o) => !o && setOnizleme(null)}
        onOnar={(id) => mut.mutate(id)}
      />

      <RepairCompareSheets
        orderId={orderId}
        shipmentId={shipmentId}
        onOrderClose={() => setOrderId(null)}
        onShipmentClose={() => setShipmentId(null)}
      />
    </>
  );
}
