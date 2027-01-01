'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { type ActionState, int, lira, str, toActionError } from '@/lib/action-result';
import { money } from '@/lib/format';

const refresh = () => {
  revalidatePath('/admin/team');
  revalidatePath('/team');
};

async function run(work: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await work();
    refresh();
    return { ok: true, message };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createTask(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const res = await api<{ status: string }>('/team/tasks', {
      method: 'POST',
      body: { departmentId: str(form, 'departmentId'), assigneeId: str(form, 'assigneeId'), title: str(form, 'title'), details: str(form, 'details'), points: int(form, 'points'), doneOn: str(form, 'doneOn') },
    });
    return res.status === 'approved' ? 'سُجّلت المهمة ومعتمدة' : 'أُرسلت المهمة للاعتماد';
  });
}

export async function reviewTask(id: string, decision: 'approved' | 'rejected', _: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    await api(`/team/tasks/${id}/review`, { method: 'POST', body: { decision, note: str(form, 'note') } });
    return decision === 'approved' ? 'اعتُمدت' : 'رُفضت';
  });
}

export async function deleteTask(id: string): Promise<ActionState> {
  return run(async () => {
    await api(`/team/tasks/${id}`, { method: 'DELETE' });
    return 'حُذفت';
  });
}

export async function addLedgerEntry(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const kind = str(form, 'kind');
    await api('/admin/team/ledger', {
      method: 'POST',
      body: { kind, category: str(form, 'category'), amount: lira(form, 'amount'), occurredOn: str(form, 'occurredOn'), method: str(form, 'method'), counterparty: str(form, 'counterparty'), note: str(form, 'note') },
    });
    return kind === 'income' ? 'سُجّل الدخل' : 'سُجّل المصروف';
  });
}

export async function deleteLedgerEntry(id: string): Promise<ActionState> {
  return run(async () => {
    await api(`/admin/team/ledger/${id}`, { method: 'DELETE' });
    return 'حُذفت الحركة';
  });
}

export async function closeMonth(month: string): Promise<ActionState> {
  return run(async () => {
    await api(`/admin/team/periods/${month}/close`, { method: 'POST' });
    return 'أُغلق الشهر وثُبّتت حصص الأعضاء';
  });
}

export async function recordPayout(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const res = await api<{ due: number }>('/admin/team/payouts', {
      method: 'POST',
      body: { userId: str(form, 'userId'), amount: lira(form, 'amount'), method: str(form, 'method'), paidOn: str(form, 'paidOn'), reference: str(form, 'reference'), note: str(form, 'note') },
    });
    return `سُجّلت الدفعة — الباقي له ${money(res.due)}`;
  });
}

export async function createDepartment(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    await api('/admin/team/departments', { method: 'POST', body: { name: str(form, 'name') } });
    return 'أُضيف القسم — عدّل النسب ليصبح المجموع 100٪';
  });
}

export async function setDepartmentActive(id: string, active: boolean): Promise<ActionState> {
  return run(async () => {
    await api(`/admin/team/departments/${id}`, { method: 'PATCH', body: { active } });
    return active ? 'فُعّل القسم' : 'أُوقف القسم';
  });
}

export async function saveShares(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const shares = form
      .getAll('departmentId')
      .map((id, i) => ({ departmentId: String(id), shareBps: Math.round(Number(String(form.getAll('percent')[i] ?? '0').replace(',', '.')) * 100) }));
    await api('/admin/team/shares', { method: 'PUT', body: { shares } });
    return 'حُفظت النسب — تُطبّق على الأشهر المفتوحة';
  });
}

export async function addMember(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    await api('/admin/team/members', {
      method: 'POST',
      body: { phone: str(form, 'phone'), name: str(form, 'name'), departmentId: str(form, 'departmentId'), isHead: form.get('isHead') === 'on' },
    });
    return 'أُضيف العضو — يدخل برقمه ويرى صفحة «فريق داري»';
  });
}

export async function updateMember(id: string, patch: { isHead?: boolean; active?: boolean }): Promise<ActionState> {
  return run(async () => {
    await api(`/admin/team/members/${id}`, { method: 'PATCH', body: patch });
    return 'تم التحديث';
  });
}

export async function clearTeamDemo(): Promise<ActionState> {
  return run(async () => {
    const r = await api<{ tasks: number; entries: number; members: number }>('/admin/team/demo/clear', { method: 'POST' });
    return `مُسحت البيانات التجريبية: ${r.tasks} مهمة، ${r.entries} حركة مالية، ${r.members} عضو`;
  });
}
