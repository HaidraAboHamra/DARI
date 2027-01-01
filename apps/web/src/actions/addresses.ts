'use server';

import type { SavedAddress, SavedAddressInput } from '@dari/contracts';
import { attempt, type Outcome } from '@/lib/outcome';
import { api } from '@/lib/api';

/** Each of them answers with the whole list. */
export async function saveAddress(id: string | null, input: SavedAddressInput): Promise<Outcome<SavedAddress[]>> {
  return attempt(() => api<SavedAddress[]>(`/me/addresses${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: input }));
}

export async function removeAddress(id: string): Promise<Outcome<SavedAddress[]>> {
  return attempt(() => api<SavedAddress[]>(`/me/addresses/${id}`, { method: 'DELETE' }));
}
