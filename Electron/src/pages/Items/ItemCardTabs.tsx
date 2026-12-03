// Kumaş kartı sekmeleri: "Bilgiler" (form) + "Müşteri Kumaş Adları" + "Müşteri Renk Adları" + "Sevkler". Yalnız düzenlenen
// KUMAŞ kartında çizilir; ad sekmeleri `customer-alias:read`, "Sevkler" `report:sales` + rapor açık (karo/route ile aynı
// yüklem, `isReportOpen`) ister. Hiçbir sekme izni yoksa form bugünkü gibi tek başına durur.
import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { itemLifecycleOf } from "@/lib/item-lifecycle";
import { useOperationsVisibilityContext } from "@/pages/Operations/useOperationsVisibility";
import { PRODUCT_SHIPMENT_KEY } from "@/pages/Reports/Sales/productShipmentStatement";
import type { Item } from "./types";
import { ItemCustomerColorAliasesPanel } from "./ItemCustomerColorAliasesPanel";
import { ItemCustomerItemAliasesPanel } from "./ItemCustomerItemAliasesPanel";
import { ItemShipmentsPanel } from "./ItemShipmentsPanel";

interface Props {
  /** Düzenlenen kart; yeni kartta null. */
  item: Item | null | undefined;
  children: ReactNode;
}

export function ItemCardTabs({ item, children }: Props) {
  const { hasPermission } = useRoleAccess();
  const { isReportOpen } = useOperationsVisibilityContext();
  const aliases = hasPermission("customer-alias:read");
  const shipments = hasPermission("report:sales") && isReportOpen(PRODUCT_SHIPMENT_KEY);
  if (!item || item.itemType !== "FABRIC" || (!aliases && !shipments)) return <>{children}</>;
  return (
    <Tabs defaultValue="info">
      <TabsList>
        <TabsTrigger value="info">Bilgiler</TabsTrigger>
        {aliases ? <TabsTrigger value="customer-item-aliases">Müşteri Kumaş Adları</TabsTrigger> : null}
        {aliases ? <TabsTrigger value="customer-color-aliases">Müşteri Renk Adları</TabsTrigger> : null}
        {shipments ? <TabsTrigger value="shipments">Sevkler</TabsTrigger> : null}
      </TabsList>
      <TabsContent value="info">{children}</TabsContent>
      {aliases ? (
        <TabsContent value="customer-item-aliases">
          <ItemCustomerItemAliasesPanel item={{ id: item.id, name: item.name, lifecycle: itemLifecycleOf(item) }} />
        </TabsContent>
      ) : null}
      {aliases ? (
        <TabsContent value="customer-color-aliases">
          <ItemCustomerColorAliasesPanel
            item={{
              id: item.id,
              name: item.name,
              lifecycle: itemLifecycleOf(item),
              allowedColorIds: (item.allowedColors ?? []).map((c) => c.colorId),
            }}
          />
        </TabsContent>
      ) : null}
      {shipments ? (
        <TabsContent value="shipments">
          <ItemShipmentsPanel item={{ id: item.id, name: item.name }} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
