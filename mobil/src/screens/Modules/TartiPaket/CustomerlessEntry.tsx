import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { packingService } from '../../../services/packing.service';
import { CUSTOMERLESS_EMPTY_META, CUSTOMERLESS_ENTRY_TITLE, customerlessEntryMeta } from './sevkGiris';
import { PoolEntryRow } from './PoolEntryRow';

/**
 * Sabit "Müşterisiz çuvallar" girişi — aramadan BAĞIMSIZ, hep cari listesinin başında;
 * müşterisiz çuval yokken de açılır (yeni çuval oradan). Biçim parti adımının havuz
 * satırıyla ORTAK (`PoolEntryRow`, tek satır). Sayı ayrı, aramasız ilk sayfa sorgusundan
 * (sunucu kovayı yalnız çuval varken ekler); anahtar `['sack-search','customers', …]`
 * önekinde → liste tazelenince o da tazelenir.
 */
export function CustomerlessEntry({ onPress }: { onPress: () => void }) {
  const q = useQuery({
    queryKey: ['sack-search', 'customers', 'customerless-entry'],
    queryFn: () => packingService.listSackCustomers({ withSacksOnly: true, limit: 1 }),
    staleTime: 10_000,
  });
  const meta = customerlessEntryMeta(q.data?.data?.items);
  return (
    <PoolEntryRow
      title={CUSTOMERLESS_ENTRY_TITLE}
      meta={meta ?? '…'}
      dim={meta === CUSTOMERLESS_EMPTY_META}
      onPress={onPress}
      testID="sevk-giris-customerless"
    />
  );
}
