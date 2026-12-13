import type { BusinessStatus, PlanId, PlatformRole, Vertical } from './enums';
import type { PlatformPermission } from './domain/platform-permissions';

/** The staff home screen. Sections a role may not see come back as null. */
export interface AdminDashboard {
  role: PlatformRole;
  permissions: PlatformPermission[];
  people: { users: number; new7d: number; staff: number } | null;
  merchants: { active: number; pendingReview: number; paying: number; newThisWeek: number } | null;
  orders: { today: number; week: number; gmv7d: number; perDay: { day: string; orders: number }[] } | null;
  subscriptions: { pendingRequests: number; revenue30d: number; expiringSoon: number } | null;
  money: { cashOnHand: number; totalDue: number } | null;
  /** Work waiting for staff, per area (null = not this person's area). */
  inbox: {
    topups: number | null;
    withdrawals: number | null;
    drivers: number | null;
    sos: number | null;
    liveRides: number | null;
  };
}

export interface AdminMerchantRow {
  id: string;
  slug: string;
  name: string;
  vertical: Vertical;
  status: BusinessStatus;
  phone: string | null;
  logoUrl: string | null;
  plan: PlanId;
  effectivePlan: PlanId;
  planExpiresAt: string | null;
  isFeatured: boolean;
  isVerified: boolean;
  owner: { name: string | null; phone: string } | null;
  createdAt: string;
}

export interface AdminUserRow {
  id: string;
  name: string | null;
  phone: string;
  role: PlatformRole;
  permissions: string[];
  businesses: number;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  businessName: string | null;
  actor: { name: string | null; phone: string } | null;
  changes: Record<string, unknown> | null;
  createdAt: string;
}
