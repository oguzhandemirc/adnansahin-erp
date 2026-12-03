// Cariler listesinden açılan büyük "Cari özeti" penceresi (müşteri 360, SADE).
// Veri ve bölümler cari kartının "Özet" sekmesiyle AYNI kaynaktan (`useCustomerSummary*`,
// `CustomerSummaryStrip`, `CustomerSummaryTables`, `SummarySection`); burada yalnız düzen var:
// sabit başlık (künye + Düzenle) → şerit → sekmeler. Finans verisi yok (kapsam dışı).
import type { MouseEvent, ReactNode } from "react";
import { MapPin, Pencil, Phone, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { InfoHint } from "@/components/ui/info-hint";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PermissionGate } from "@/components/PermissionGate";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import { formatNumber } from "@/lib/format";
import { partnerRoleBadges } from "@/lib/partnerRoles";
import type { Customer } from "../types";
import { CustomerSummaryStrip } from "./CustomerSummaryStrip";
import { OpenOrdersTable, OrderProfileTable, RecentOrdersTable, ReturnsTable, ShipmentsTable } from "./CustomerSummaryTables";
import { orderFocusPath, shipmentDetailPath, summaryPaths } from "./CustomerSummaryTab";
import { SummarySection } from "./SummarySection";
import { SUMMARY_LIMIT } from "./customerSummaryService";
import { useCustomerSummaryAccess, useCustomerSummaryQueries, type CustomerSummaryAccess, type CustomerSummaryQueries } from "./useCustomerSummary";

interface Props {
  /** null → pencere kapalı. Liste satırı yeterli: künye alanları liste cevabında var. */
  customer: Customer | null;
  onOpenChange: (open: boolean) => void;
  /** Başlıktaki "Düzenle" — verilmezse düğme çizilmez. */
  onEdit?: (customer: Customer) => void;
}

export function CustomerOverviewDialog({ customer, onOpenChange, onEdit }: Props) {
  return (
    <Dialog open={customer !== null} onOpenChange={onOpenChange}>
      <DialogContent
        // Genişlik kapsayıcıya göre (sekmeye gömülü pencerede kenar çubuğu payı kalır);
        // yükseklik sabit, gövde kendi içinde kayar, başlık + şerit yerinde durur.
        className="flex h-[88vh] w-[min(1400px,calc(100%-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0"
        data-testid="customer-overview"
      >
        {customer ? <OverviewBody key={customer.id} customer={customer} onOpenChange={onOpenChange} onEdit={onEdit} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function OverviewBody({ customer, onOpenChange, onEdit }: { customer: Customer } & Omit<Props, "customer">) {
  const access = useCustomerSummaryAccess();
  const q = useCustomerSummaryQueries(customer.id, access);
  const openTarget = useOpenTarget();
  // Satırdan kayda: pencere kapanır, hedef aktif sekmede (değiştirici tuşla yeni sekmede) açılır.
  const go = (path: string, e: MouseEvent) => {
    onOpenChange(false);
    openTarget(path, e);
  };
  const tabs = overviewTabs(customer.id, access, q, go);

  return (
    <>
      <OverviewHeader customer={customer} onEdit={onEdit} />
      <div className="shrink-0 border-b bg-muted/20 px-6 py-3 empty:hidden">
        <CustomerSummaryStrip access={access} q={q} />
      </div>
      {tabs.length === 0 ? (
        <p className="px-6 py-8 text-sm text-muted-foreground">Bu cari için görebileceğin özet bölümü yok.</p>
      ) : (
        <Tabs defaultValue={tabs[0]?.value} className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 px-6 pt-3">
            <TabsList>
              {tabs.map((t) => (
                <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                  {t.label}
                  {t.count != null && <span className="text-xs tabular-nums text-muted-foreground">{formatNumber(t.count, 0)}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
            <InfoHint
              className="ml-auto"
              text="Sevk rakamları brüttür, iptal edilen siparişler sayılmaz. Sipariş ya da sevk satırına tıklayınca kayda gidilir; Ctrl/Cmd + tık yeni sekmede açar."
            />
          </div>
          {tabs.map((t) => (
            <TabsContent key={t.value} value={t.value} className="mt-0 min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-6 pt-3">
              {t.body}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </>
  );
}

interface OverviewTab {
  value: string;
  label: string;
  /** Sekme adının yanındaki toplam — yalnız ucun verdiği sayı (istemcide sayma yok). */
  count?: number;
  body: ReactNode;
}

/** İzinli bölümlerden sekmeler; bölüm/tablo bileşenleri cari kartının "Özet" sekmesiyle ortak. */
function overviewTabs(
  customerId: string,
  access: CustomerSummaryAccess,
  q: CustomerSummaryQueries,
  go: (path: string, e: MouseEvent) => void,
): OverviewTab[] {
  const p = summaryPaths(customerId);
  const last = `son ${SUMMARY_LIMIT}`;
  const orders = q.orders.data?.data ?? [];
  const open = q.open.data?.data ?? [];
  const shipments = q.shipments.data?.data ?? [];
  const returns = q.returns.data?.data ?? [];
  const profile = q.profile.data?.data ?? [];

  const tabs: OverviewTab[] = [];
  if (access.orders || access.shipping) {
    tabs.push({
      value: "orders",
      label: "Siparişler",
      count: q.stats.data?.data.totalCount,
      body: (
        <>
          {access.shipping && (
            <SummarySection title="Açık siparişler" query={q.open} empty={open.length === 0} seeAllPath={access.link.orders ? p.openOrders : undefined}>
              <OpenOrdersTable orders={open} onOpen={access.link.orders ? (r, e) => go(orderFocusPath(r.order.id), e) : undefined} />
            </SummarySection>
          )}
          {access.orders && (
            <SummarySection title="Son siparişler" note={last} query={q.orders} empty={orders.length === 0} seeAllPath={access.link.orders ? p.orders : undefined}>
              <RecentOrdersTable rows={orders} onOpen={access.link.orders ? (o, e) => go(orderFocusPath(o.id), e) : undefined} />
            </SummarySection>
          )}
        </>
      ),
    });
  }
  if (access.shipping) {
    tabs.push({
      value: "shipments",
      label: "Sevkler",
      count: q.shipments.data?.summary?.shipmentCount,
      body: (
        <SummarySection title="Sevk edilenler" note={`${last} · brüt`} query={q.shipments} empty={shipments.length === 0} seeAllPath={access.link.shipping ? p.shipments : undefined}>
          <ShipmentsTable rows={shipments} onOpen={access.link.shipping ? (s, e) => go(shipmentDetailPath(s.kind, s.id), e) : undefined} />
        </SummarySection>
      ),
    });
  }
  if (access.returns) {
    tabs.push({
      value: "returns",
      label: "İadeler",
      count: q.returns.data?.summary?.count,
      body: (
        <SummarySection title="İadeler" note={last} query={q.returns} empty={returns.length === 0} seeAllPath={access.link.returns ? p.returns : undefined}>
          <ReturnsTable rows={returns} />
        </SummarySection>
      ),
    });
  }
  if (access.orderProfile) {
    tabs.push({
      value: "profile",
      label: "En çok alınan",
      body: (
        <SummarySection title="En çok alınan" note="tüm zamanlar" query={q.profile} empty={profile.length === 0} seeAllPath={p.orderProfile}>
          <OrderProfileTable rows={profile} />
        </SummarySection>
      ),
    });
  }

  return tabs;
}

function OverviewHeader({ customer, onEdit }: { customer: Customer; onEdit?: (c: Customer) => void }) {
  const place = [customer.district, customer.city].filter(Boolean).join(" / ");
  const facts: { key: string; icon?: ReactNode; text: string; title: string }[] = [];
  if (place) facts.push({ key: "place", icon: <MapPin className="h-3.5 w-3.5" />, text: place, title: "İlçe / şehir" });
  if (customer.contactName) facts.push({ key: "contact", icon: <User className="h-3.5 w-3.5" />, text: customer.contactName, title: "Yetkili" });
  if (customer.contactPhone) facts.push({ key: "phone", icon: <Phone className="h-3.5 w-3.5" />, text: customer.contactPhone, title: "Telefon" });
  if (customer.taxNumber) facts.push({ key: "tax", text: `VKN ${customer.taxNumber}`, title: "Vergi no" });

  return (
    // pr-14: sağ üstteki kapat (X) düğmesine yer.
    <div className="flex shrink-0 items-start gap-4 border-b px-6 py-4 pr-14">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <DialogTitle className="truncate text-xl" title={customer.name}>
            {customer.name}
          </DialogTitle>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{customer.code}</span>
          {partnerRoleBadges(customer).map((label) => (
            <Badge key={label} className="shrink-0" variant={label === "Müşteri" ? "default" : label === "Tedarikçi" ? "secondary" : "outline"}>
              {label}
            </Badge>
          ))}
          {!customer.isActive && (
            <Badge className="shrink-0" variant="muted">
              Pasif
            </Badge>
          )}
        </div>
        <DialogDescription asChild>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm text-muted-foreground" data-testid="overview-facts">
            {facts.length === 0 ? (
              <span>Künye bilgisi girilmemiş</span>
            ) : (
              facts.map((f) => (
                <span key={f.key} className="inline-flex min-w-0 items-center gap-1" title={f.title}>
                  {f.icon}
                  <span className="truncate">{f.text}</span>
                </span>
              ))
            )}
          </div>
        </DialogDescription>
      </div>
      {onEdit && (
        <PermissionGate permission="customer:write">
          <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={() => onEdit(customer)}>
            <Pencil className="h-3.5 w-3.5" /> Düzenle
          </Button>
        </PermissionGate>
      )}
    </div>
  );
}
