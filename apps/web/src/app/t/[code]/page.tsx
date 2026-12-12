import type { Product, TableMenu } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { GuestTable } from './guest-table';

export const metadata: Metadata = { title: 'طاولتك', robots: { index: false } };

/** The page behind a table's QR code: no account, no app — the menu, the order so far, and two buttons for the waiter. */
export default async function TablePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(code)) notFound();
  let table: TableMenu;
  try {
    table = await api<TableMenu>(`/tables/${code}`, { authenticated: false });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const menu = table.qrOrdering ? await api<Product[]>(`/businesses/${table.business.id}/products`, { authenticated: false, revalidate: 60 }).catch(() => []) : [];
  return <GuestTable code={code} initial={table} menu={menu.filter((p) => p.isAvailable)} />;
}
