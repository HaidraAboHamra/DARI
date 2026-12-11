import type { LedgerCategory, LedgerKind, LedgerSource, PaymentMethod, TaskStatus } from './enums';

export interface TeamPerson {
  id: string;
  name: string | null;
  phone: string;
}

export interface TeamDepartment {
  id: string;
  name: string;
  shareBps: number;
  active: boolean;
  members: TeamMember[];
}

export interface TeamMember {
  id: string;
  departmentId: string;
  user: TeamPerson;
  isHead: boolean;
  active: boolean;
}

export interface TeamTask {
  id: string;
  departmentId: string;
  departmentName: string;
  assignee: TeamPerson;
  title: string;
  details: string | null;
  points: number;
  status: TaskStatus;
  month: string;
  doneOn: string;
  createdBy: TeamPerson;
  reviewedBy: TeamPerson | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  /** The month is closed: the task can no longer change. */
  locked: boolean;
}

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  category: LedgerCategory;
  amount: number;
  occurredOn: string;
  method: PaymentMethod;
  counterparty: string | null;
  note: string | null;
  source: LedgerSource;
  recordedBy: TeamPerson;
  createdAt: string;
}

export interface PeriodDepartment {
  departmentId: string;
  name: string;
  shareBps: number;
  share: number;
  carryIn: number;
  pool: number;
  points: number;
  allocated: number;
  carryOut: number;
  members: { user: TeamPerson; points: number; amount: number }[];
}

/** One month of the team ledger: live preview while open, frozen once closed. */
export interface PeriodSummary {
  month: string;
  status: 'open' | 'closed';
  /** This month can be closed now (the previous one is closed and it has ended). */
  closable: boolean;
  closeBlockedReason: string | null;
  income: number;
  expenses: number;
  profit: number;
  lossCarryIn: number;
  distributable: number;
  lossCarryOut: number;
  incomeByCategory: { category: LedgerCategory; amount: number }[];
  expensesByCategory: { category: LedgerCategory; amount: number }[];
  /** Paid out to members during this month (cash out, not an expense). */
  payouts: number;
  departments: PeriodDepartment[];
  pendingTasks: number;
  closedAt: string | null;
  closedBy: TeamPerson | null;
}

export interface MemberBalance {
  user: TeamPerson;
  departments: string[];
  /** From closed months. */
  earned: number;
  paid: number;
  due: number;
}

export interface Payout {
  id: string;
  user: TeamPerson;
  amount: number;
  method: PaymentMethod;
  paidOn: string;
  reference: string | null;
  note: string | null;
  recordedBy: TeamPerson;
  createdAt: string;
}

export interface FinanceOverview {
  /** All income − expenses − payouts ever recorded: what should be in the till. */
  cashOnHand: number;
  totalIncome: number;
  totalExpenses: number;
  totalPayouts: number;
  totalDue: number;
  lastClosedMonth: string | null;
  months: { month: string; status: 'open' | 'closed'; income: number; expenses: number; profit: number }[];
}

export interface TeamMe {
  memberships: { departmentId: string; departmentName: string; isHead: boolean; shareBps: number }[];
  isAdmin: boolean;
  month: string;
  /** This month so far (open): approved points and expected amount per department. */
  current: { departmentId: string; points: number; departmentPoints: number; expected: number }[];
  pendingTasks: number;
  balance: { earned: number; paid: number; due: number };
  history: { month: string; departmentId: string; departmentName: string; points: number; amount: number }[];
  payouts: Payout[];
}
