// Tablet sevk partisi yönetimi uçları — yol ve gövde masaüstü `sackHubService` ile birebir,
// alanlar `shipping.controller.ts` şemalarından (packingGroupUpdate/Sacks/Release, bulkSackIds).
// Gövdeyi elle kuran istemci sessiz bir allowlist'tir: release gövdesine id girerse `.strict()` 400 verir.
import { packingService } from './packing.service';
import { apiClient } from './api';

jest.mock('./api', () => {
  const ok = (data: unknown) => Promise.resolve({ data });
  return {
    apiClient: {
      post: jest.fn(() => ok({ success: true, data: { name: 'P-1', released: 0, skippedPlanned: 0 } })),
      patch: jest.fn(() => ok({ success: true, data: { name: 'P-1' } })),
      delete: jest.fn(() => ok({ success: true, data: { id: 'g1' } })),
      get: jest.fn(),
    },
  };
});
const post = apiClient.post as unknown as jest.Mock;
const patch = apiClient.patch as unknown as jest.Mock;
const del = apiClient.delete as unknown as jest.Mock;
const get = apiClient.get as unknown as jest.Mock;
const last = (m: jest.Mock) => m.mock.calls.at(-1) ?? [];

describe('parti yönetimi uçları', () => {
  it('adı / notu düzenle: PATCH /packing-groups/:id', async () => {
    await packingService.updatePackingGroup('g1', { note: null });
    expect(last(patch)).toEqual(['/shipping/packing-groups/g1', { note: null }]);
  });
  it('Partiye Al: yeni / var olan / havuz', async () => {
    await packingService.createPackingGroupWithSacks({ customerId: 'c1', sackIds: ['s1'], clientToken: 't1' });
    expect(last(post)).toEqual(['/shipping/packing-groups', { customerId: 'c1', sackIds: ['s1'], clientToken: 't1' }]);
    await packingService.addSacksToPackingGroup('g2', ['s1']);
    expect(last(post)).toEqual(['/shipping/packing-groups/g2/sacks', { sackIds: ['s1'] }]);
    await packingService.removeSacksFromPackingGroup(['s1']);
    expect(last(post)).toEqual(['/shipping/packing-groups/remove-sacks', { sackIds: ['s1'] }]);
  });
  it('⭐ havuza çıkar: gövde YALNIZ hedef (kapsam sunucuda)', async () => {
    await packingService.releasePackingGroupSacks('g1', 'GENERAL');
    expect(last(post)).toEqual(['/shipping/packing-groups/g1/release', { target: 'GENERAL' }]);
  });
  it('sil: DELETE /packing-groups/:id', async () => {
    await packingService.deletePackingGroup('g1');
    expect(last(del)).toEqual(['/shipping/packing-groups/g1']);
  });
  it('depoya çek önizlemesi: sackIds gövdesi', async () => {
    await packingService.previewDistributeSacks(['s1', 's2']);
    expect(last(post)).toEqual(['/shipping/sacks/distribute/preview', { sackIds: ['s1', 's2'] }]);
  });
  it('⭐ partinin depodaki çuvalları cursor SONUNA kadar çekilir', async () => {
    get
      .mockResolvedValueOnce({ data: { data: [{ id: 'a' }], pagination: { nextCursor: 'c2' } } })
      .mockResolvedValueOnce({ data: { data: [{ id: 'b' }], pagination: { nextCursor: null } } });
    expect(await packingService.fetchLotWarehouseSackIds('g1')).toEqual(['a', 'b']);
    const url = String(get.mock.calls[1][0]);
    expect(url).toContain('filter%5BpackingGroupId%5D=g1');
    expect(url).toContain('filter%5Bscope%5D=POOL');
    expect(url).toContain('cursor=c2');
  });
  it('tartısız çuvallar: süzme sunucuda (cari + weighed=false + depoda)', async () => {
    get.mockResolvedValueOnce({ data: { data: [], pagination: { nextCursor: null } } });
    await packingService.listUnweighedSacks('c1');
    const url = String(last(get)[0]);
    expect(url).toContain('/shipping/sack-search?');
    expect(url).toContain('filter%5BcustomerId%5D=c1');
    expect(url).toContain('filter%5Bweighed%5D=false');
    expect(url).toContain('filter%5Bscope%5D=POOL');
  });
});
