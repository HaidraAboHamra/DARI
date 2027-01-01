import type { Place, SavedAddress } from '@dari/contracts';
import { api } from './api';
import { useAuth } from './auth';
import { setApi, useApi } from './query';

const PATH = '/me/addresses';
const keep = (list: SavedAddress[]) => setApi(PATH, list);

export interface AddressInput {
  label: string;
  place: Place;
  isDefault?: boolean;
}
export const saveAddress = async (id: string | null, body: AddressInput) => keep(await (id ? api.request<SavedAddress[]>(`${PATH}/${id}`, { method: 'PUT', body }) : api.post<SavedAddress[]>(PATH, body)));
export const removeAddress = async (id: string) => keep(await api.request<SavedAddress[]>(`${PATH}/${id}`, { method: 'DELETE' }));

/** «البيت»، «العمل»… of whoever is signed in. */
export function useAddresses() {
  const { user } = useAuth();
  const q = useApi<SavedAddress[]>(user ? PATH : null);
  return { addresses: q.data ?? [], loading: q.isLoading, refetch: q.refetch };
}
