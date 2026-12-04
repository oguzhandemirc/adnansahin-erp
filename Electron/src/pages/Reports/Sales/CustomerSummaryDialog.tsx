// Ekstreden cariye tek tık: Cariler listesindeki büyük "Cari özeti" penceresini AYNEN açar
// (2026-12-04 kullanıcı: ekstredeki "Özet" de yeni büyük pencereyi açsın). İkinci özet yazılmaz.
// Ekstre satırı yalnız cari kimliğini ve adını taşır; künye (şehir, telefon, VKN) cari kaydından
// okunur. Okuma bitene kadar başlık ekstredeki adla açılır, pencere beklemez.
import { useQuery } from "@tanstack/react-query";
import { CustomerOverviewDialog } from "@/pages/Customers/summary/CustomerOverviewDialog";
import { customerService } from "@/pages/Customers/service";
import type { Customer } from "@/pages/Customers/types";

export interface CustomerSummaryTarget {
  customerId: string;
  label: string;
}

export function CustomerSummaryDialog({ target, onClose }: { target: CustomerSummaryTarget | null; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["customer", target?.customerId],
    queryFn: async () => (await customerService.getById(target!.customerId)).data,
    enabled: target !== null,
    staleTime: 60_000,
  });
  const customer: Customer | null = target
    ? data && data.id === target.customerId
      ? data
      : ({ id: target.customerId, name: target.label } as Customer)
    : null;
  return <CustomerOverviewDialog customer={customer} onOpenChange={(o) => (o ? undefined : onClose())} />;
}
