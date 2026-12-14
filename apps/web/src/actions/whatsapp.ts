'use server';

import { api } from '@/lib/api';

export interface WhatsAppStatus {
  configured: boolean;
  state?: string;
  qr?: string | null;
  phone?: string | null;
  error?: string | null;
  /** The API or the gateway could not be reached. */
  unreachable?: boolean;
}

/** Polled by the «ربط واتساب» admin page (the API checks settings.manage). */
export async function whatsappStatus(): Promise<WhatsAppStatus> {
  try {
    return await api<WhatsAppStatus>('/admin/whatsapp');
  } catch {
    return { configured: true, unreachable: true };
  }
}

export async function whatsappLogout(): Promise<{ ok: boolean }> {
  try {
    await api('/admin/whatsapp/logout', { method: 'POST' });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
