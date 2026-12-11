/**
 * Team profit sharing (platform-wide, monthly).
 *
 * profit        = income − expenses of the month
 * distributable = max(0, profit − loss carried from earlier months)
 * department    = distributable × its share (shares sum to 100 %) + what it carried over
 * member        = department pool × member points ÷ department points (approved tasks only)
 *
 * A department with no approved points keeps its pool for the next month. A loss is carried
 * forward and absorbed by later profit before anything is shared. Every split uses the
 * largest-remainder method so whole SYP amounts always add up exactly.
 */

/** 100 % in basis points. */
export const FULL_SHARE_BPS = 10_000;
/** Calendar of the team ledger (Salamiyah). */
export const TEAM_TIME_ZONE = 'Asia/Damascus';

export interface DepartmentShareInput {
  id: string;
  shareBps: number;
  /** Pool carried from earlier months because nobody had approved tasks. */
  carryIn: number;
}

export interface MemberPointsInput {
  departmentId: string;
  userId: string;
  points: number;
}

export interface DistributionInput {
  income: number;
  expenses: number;
  /** Loss from earlier months not yet absorbed (≥ 0). */
  lossCarryIn: number;
  departments: DepartmentShareInput[];
  points: MemberPointsInput[];
}

export interface DepartmentResult {
  departmentId: string;
  shareBps: number;
  /** This month's share of the distributable profit. */
  share: number;
  carryIn: number;
  /** share + carryIn. */
  pool: number;
  points: number;
  /** Paid to members this month. */
  allocated: number;
  /** Kept for next month (no approved tasks). */
  carryOut: number;
}

export interface MemberAllocation {
  departmentId: string;
  userId: string;
  points: number;
  amount: number;
}

export interface DistributionResult {
  income: number;
  expenses: number;
  profit: number;
  lossCarryIn: number;
  distributable: number;
  lossCarryOut: number;
  departments: DepartmentResult[];
  allocations: MemberAllocation[];
}

/** Splits `total` by `weights` into whole numbers that add up to `total` exactly. */
export function splitByWeights(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  let rest = total - parts.reduce((a, p) => a + p, 0);
  const order = exact.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    parts[i]! += 1;
    rest -= 1;
  }
  return parts;
}

export function distributeProfit(input: DistributionInput): DistributionResult {
  const profit = input.income - input.expenses;
  const net = profit - Math.max(0, input.lossCarryIn);
  const distributable = Math.max(0, net);
  const lossCarryOut = Math.max(0, -net);
  const shares = splitByWeights(
    distributable,
    input.departments.map((d) => d.shareBps),
  );

  const departments: DepartmentResult[] = [];
  const allocations: MemberAllocation[] = [];
  input.departments.forEach((d, i) => {
    const share = shares[i] ?? 0;
    const pool = share + Math.max(0, d.carryIn);
    // One row per member, points summed.
    const byMember = new Map<string, number>();
    for (const p of input.points) {
      if (p.departmentId === d.id && p.points > 0) byMember.set(p.userId, (byMember.get(p.userId) ?? 0) + p.points);
    }
    const members = [...byMember.entries()];
    const points = members.reduce((a, [, pts]) => a + pts, 0);
    if (points === 0) {
      departments.push({ departmentId: d.id, shareBps: d.shareBps, share, carryIn: d.carryIn, pool, points, allocated: 0, carryOut: pool });
      return;
    }
    const amounts = splitByWeights(
      pool,
      members.map(([, pts]) => pts),
    );
    members.forEach(([userId, pts], j) => allocations.push({ departmentId: d.id, userId, points: pts, amount: amounts[j] ?? 0 }));
    departments.push({ departmentId: d.id, shareBps: d.shareBps, share, carryIn: d.carryIn, pool, points, allocated: pool, carryOut: 0 });
  });

  return { income: input.income, expenses: input.expenses, profit, lossCarryIn: input.lossCarryIn, distributable, lossCarryOut, departments, allocations };
}

/** "YYYY-MM" of a calendar date or instant in the team's zone. */
export function monthOf(dateOrInstant: string | Date): string {
  if (typeof dateOrInstant === 'string') return dateOrInstant.slice(0, 7);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TEAM_TIME_ZONE, year: 'numeric', month: '2-digit' }).format(dateOrInstant).slice(0, 7);
}

/** First day ("YYYY-MM-01") of a "YYYY-MM" month. */
export const monthStart = (month: string): string => `${month}-01`;

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

const AR_MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

/** «تشرين الثاني 2026» — Levantine month names. */
export function monthLabelAr(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${AR_MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** Suggested task sizes. */
export const TASK_SIZES = [
  { points: 1, labelAr: 'صغيرة' },
  { points: 3, labelAr: 'متوسطة' },
  { points: 5, labelAr: 'كبيرة' },
] as const;
