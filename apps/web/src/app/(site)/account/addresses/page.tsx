import type { SavedAddress } from '@dari/contracts';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { requireUser } from '@/lib/guards';
import { AddressBook } from './address-book';

export const metadata: Metadata = { title: 'عناويني' };

export default async function AddressesPage() {
  await requireUser('/account/addresses');
  const addresses = await api<SavedAddress[]>('/me/addresses');
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="عناويني" subtitle="تختارها بضغطة واحدة عند الطلب" />
      <AddressBook initial={addresses} />
    </div>
  );
}
