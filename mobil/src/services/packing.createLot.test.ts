// Tablet "Yeni Parti" gövdesi — masaüstü `createPackingGroup({ customerId, sackIds: [], clientToken })` ikizi.
// Gövdeyi elle kuran istemci sessiz bir allowlist'tir: alan düşerse sunucu boş partiyi kuramaz ya da
// çift dokunuş iki parti doğurur (token yok).
import { packingService } from './packing.service';
import { apiClient } from './api';

jest.mock('./api', () => ({
  apiClient: { post: jest.fn(() => Promise.resolve({ data: { success: true, data: { id: 'g1', name: 'P-4' } } })) },
}));
const post = apiClient.post as unknown as jest.Mock;

describe('packingService.createEmptyPackingLot', () => {
  it('boş parti: uç, çuvalsız gövde ve istemci anahtarı', async () => {
    const res = await packingService.createEmptyPackingLot({ customerId: 'c1', clientToken: 't1' });
    expect(post.mock.calls.at(-1)?.[0]).toBe('/shipping/packing-groups');
    expect(post.mock.calls.at(-1)?.[1]).toEqual({ customerId: 'c1', sackIds: [], clientToken: 't1' });
    expect(res.data.id).toBe('g1');
  });
});
