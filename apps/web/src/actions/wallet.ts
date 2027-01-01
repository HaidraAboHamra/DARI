'use server';

import { type BusinessDetail, type CommissionSettings, DEFAULT_WALLET_SETTINGS, TOPUP_CHANNELS, VERTICALS, type WalletMoveResult, type WalletSettings } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, int, lira, str, toActionError } from '@/lib/action-result';
import { money } from '@/lib/format';

/** Customer: «أرسلت التحويل» — finance checks the operation number, then the balance is credited. */
export async function requestTopup(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/wallet/topups', { method: 'POST', body: { channel: str(form, 'channel'), amount: lira(form, 'amount'), reference: str(form, 'reference') } });
    revalidatePath('/wallet');
    return { ok: true, message: 'وصل طلبك. نطابق رقم العملية ثم يُضاف المبلغ لرصيدك.' };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Transfer to a friend, or (cash-in point) credit a customer who paid cash.
 * `key` is rendered with the form, so a double submit or a retry moves the money once.
 */
export async function moveMoney(kind: 'transfer' | 'cash-in', _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const r = await api<WalletMoveResult>(`/wallet/${kind}`, {
      method: 'POST',
      body: { phone: str(form, 'phone'), amount: lira(form, 'amount'), key: str(form, 'key'), ...(kind === 'transfer' && { note: str(form, 'note') }) },
    });
    revalidatePath('/wallet');
    return { ok: true, message: `تم: ${money(lira(form, 'amount') ?? 0)} إلى ${r.counterparty}` };
  } catch (err) {
    return toActionError(err);
  }
}

// ── Staff ─────────────────────────────────────────────────────────────────────────────────────

export async function decideTopup(id: string, approve: boolean, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/wallet/topups/${id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: approve ? {} : { reason: str(form, 'reason') } });
    revalidatePath('/admin/wallet');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveCashInPoint(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/admin/wallet/points', {
      method: 'POST',
      body: { phone: str(form, 'phone'), kind: str(form, 'kind'), label: str(form, 'label'), creditLimit: lira(form, 'creditLimit') ?? 0 },
    });
    revalidatePath('/admin/wallet');
    return { ok: true, message: 'تم حفظ نقطة الشحن' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function disableCashInPoint(userId: string): Promise<ActionState> {
  try {
    await api(`/admin/wallet/points/${userId}`, { method: 'DELETE' });
    revalidatePath('/admin/wallet');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** + credits the wallet, − debits it (a leading minus sign or the «خصم» choice). */
export async function adjustWallet(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const amount = (lira(form, 'amount') ?? 0) * (str(form, 'direction') === 'debit' ? -1 : 1);
    const r = await api<WalletMoveResult>('/admin/wallet/adjust', { method: 'POST', body: { phone: str(form, 'phone'), amount, reason: str(form, 'reason') } });
    revalidatePath('/admin/wallet');
    return { ok: true, message: `تم. رصيد ${r.counterparty} الآن ${money(r.balance)}` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveWalletSettings(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const settings: WalletSettings = {
      channels: Object.fromEntries(
        TOPUP_CHANNELS.map((c) => [c, { enabled: form.get(`${c}.enabled`) === 'on', account: str(form, `${c}.account`) ?? '', holder: str(form, `${c}.holder`) ?? '' }]),
      ) as WalletSettings['channels'],
      minTopup: lira(form, 'minTopup') ?? DEFAULT_WALLET_SETTINGS.minTopup,
      maxTopup: lira(form, 'maxTopup') ?? DEFAULT_WALLET_SETTINGS.maxTopup,
      dailyTransferLimit: lira(form, 'dailyTransferLimit') ?? DEFAULT_WALLET_SETTINGS.dailyTransferLimit,
      dailyCashInLimit: lira(form, 'dailyCashInLimit') ?? DEFAULT_WALLET_SETTINGS.dailyCashInLimit,
    };
    await api('/admin/wallet/settings', { method: 'PUT', body: settings });
    revalidatePath('/admin/wallet');
    return { ok: true, message: 'تم حفظ الإعدادات' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Percent in the form → basis points (10 → 1000). */
const pctBps = (form: FormData, name: string): number | undefined => {
  const raw = str(form, name);
  if (raw === undefined) return undefined;
  const v = Number(raw.replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : undefined;
};

export async function saveCommissions(current: CommissionSettings, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    const byVertical: CommissionSettings['byVertical'] = {};
    for (const v of VERTICALS) {
      const bps = pctBps(form, `v.${v}`);
      if (bps !== undefined) byVertical[v] = bps;
    }
    const byBusiness = { ...current.byBusiness };
    for (const id of Object.keys(byBusiness)) if (form.get(`drop.${id}`) === 'on') delete byBusiness[id];
    const slug = str(form, 'businessSlug');
    const rate = pctBps(form, 'businessRate');
    if (slug && rate !== undefined) {
      const b = await api<BusinessDetail>(`/businesses/by-slug/${encodeURIComponent(slug.replace(/^.*\/b\//, ''))}`);
      byBusiness[b.id] = rate;
    }
    const settings: CommissionSettings = {
      defaultBps: pctBps(form, 'default') ?? current.defaultBps,
      byVertical,
      byBusiness,
      businessCreditLimit: lira(form, 'businessCreditLimit') ?? current.businessCreditLimit,
    };
    await api('/admin/wallet/commissions', { method: 'PUT', body: settings });
    revalidatePath('/admin/wallet');
    return { ok: true, message: 'تم حفظ العمولات' };
  } catch (err) {
    return toActionError(err);
  }
}

/** Finance: pay a withdrawal (with the mobile-money operation number) or return it to the wallet. */
export async function decideWithdrawal(id: string, pay: boolean, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api(`/admin/withdrawals/${id}/${pay ? 'pay' : 'reject'}`, { method: 'POST', body: pay ? { reference: str(form, 'reference') || undefined } : { reason: str(form, 'reason') } });
    revalidatePath('/admin/wallet');
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveWithdrawalSettings(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api('/admin/withdrawals/settings', { method: 'PUT', body: { minAmount: lira(form, 'minAmount'), maxPending: int(form, 'maxPending') } });
    revalidatePath('/admin/wallet');
    return { ok: true, message: 'حُفظت حدود السحب' };
  } catch (err) {
    return toActionError(err);
  }
}

/** A driver or merchant asks to withdraw earnings. */
export async function requestWithdrawal(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const businessId = str(form, 'businessId') || undefined;
    await api('/wallet/withdrawals', { method: 'POST', body: { amount: lira(form, 'amount'), channel: str(form, 'channel'), account: str(form, 'account'), businessId } });
    revalidatePath('/wallet');
    if (businessId) revalidatePath(`/merchant/${businessId}`, 'layout');
    return { ok: true, message: 'وصل طلب السحب؛ سنحوّل المبلغ خلال يوم عمل' };
  } catch (err) {
    return toActionError(err);
  }
}
