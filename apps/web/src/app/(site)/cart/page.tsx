import type { SavedAddress } from '@dari/contracts';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { currentUser } from '@/lib/session';
import { Checkout } from './checkout';

export const metadata: Metadata = { title: 'السلة' };

export default async function CartPage() {
  const user = await currentUser();
  const addresses = user ? await api<SavedAddress[]>('/me/addresses') : [];
  return (
    <>
      <PageHeader title="السلة" />
      <Checkout signedIn={user !== null} addresses={addresses} />
    </>
  );
}
