import { Inject, Injectable } from '@nestjs/common';
import { isStaff } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database } from '../../infrastructure/database/database.module';
import {
  bookings,
  businesses,
  businessMembers,
  couriers,
  customerRelationships,
  deliveryMessages,
  deliveryTasks,
  deviceTokens,
  favorites,
  jobApplications,
  loyaltyAccounts,
  notifications,
  orderItems,
  orders,
  placeSuggestions,
  pointEntries,
  reviews,
  serviceRequests,
  sessions,
  tickets,
  userAddresses,
  userIdentities,
  userPasswords,
  users,
  viewingRequests,
  walletAccounts,
} from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { toProfile } from './users.service';

const OPEN_ORDER = ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'] as const;
const OPEN_DELIVERY = ['requested', 'assigned', 'picked_up'] as const;

/**
 * The account holder's data rights (Syrian Law 12/2024 on personal data):
 * a full copy of what Dari holds about them, and erasure on request.
 *
 * Erasure removes everything that identifies the person (phone, name, devices,
 * sessions, favourites, notifications, consents, applications, reviews). Orders,
 * bookings and tickets stay as anonymous records because merchants and the
 * platform's books are legally required to keep them.
 */
@Injectable()
export class AccountService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async exportData(userId: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || user.deletedAt) throw new NotFoundError('المستخدم');

    const [myOrders, myBookings, myTickets, myServiceRequests, myApplications, myViewings, myReviews, myFavorites, myNotifications, myConsents, myMemberships, mySessions, mySuggestions, myIdentities, myDeliveries, myMessages, myCourier, myAddresses, myLoyalty, myPoints] =
      await Promise.all([
        this.db
          .select({ id: orders.id, number: orders.number, business: businesses.name, status: orders.status, fulfillment: orders.fulfillment, total: orders.total, currency: orders.currency, address: orders.address, notes: orders.notes, createdAt: orders.createdAt })
          .from(orders)
          .innerJoin(businesses, eq(businesses.id, orders.businessId))
          .where(eq(orders.customerId, userId))
          .orderBy(desc(orders.id)),
        this.db
          .select({ number: bookings.number, business: businesses.name, startsAt: bookings.startsAt, partySize: bookings.partySize, status: bookings.status, total: bookings.total, notes: bookings.notes, createdAt: bookings.createdAt })
          .from(bookings)
          .innerJoin(businesses, eq(businesses.id, bookings.businessId))
          .where(eq(bookings.customerId, userId)),
        this.db.select({ code: tickets.code, eventId: tickets.eventId, quantity: tickets.quantity, total: tickets.total, status: tickets.status, createdAt: tickets.createdAt }).from(tickets).where(eq(tickets.userId, userId)),
        this.db.select({ number: serviceRequests.number, description: serviceRequests.description, address: serviceRequests.address, status: serviceRequests.status, createdAt: serviceRequests.createdAt }).from(serviceRequests).where(eq(serviceRequests.customerId, userId)),
        this.db.select({ jobId: jobApplications.jobId, message: jobApplications.message, phone: jobApplications.phone, status: jobApplications.status, createdAt: jobApplications.createdAt }).from(jobApplications).where(eq(jobApplications.applicantId, userId)),
        this.db.select({ listingId: viewingRequests.listingId, phone: viewingRequests.phone, message: viewingRequests.message, status: viewingRequests.status, createdAt: viewingRequests.createdAt }).from(viewingRequests).where(eq(viewingRequests.requesterId, userId)),
        this.db.select({ business: businesses.name, rating: reviews.rating, body: reviews.body, createdAt: reviews.createdAt }).from(reviews).innerJoin(businesses, eq(businesses.id, reviews.businessId)).where(eq(reviews.userId, userId)),
        this.db.select({ entityType: favorites.entityType, entityId: favorites.entityId, createdAt: favorites.createdAt }).from(favorites).where(eq(favorites.userId, userId)),
        this.db.select({ title: notifications.title, body: notifications.body, createdAt: notifications.createdAt }).from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.id)).limit(500),
        this.db
          .select({ business: businesses.name, source: customerRelationships.source, ordersCount: customerRelationships.ordersCount, consentedAt: customerRelationships.consentedAt, revokedAt: customerRelationships.revokedAt })
          .from(customerRelationships)
          .innerJoin(businesses, eq(businesses.id, customerRelationships.businessId))
          .where(eq(customerRelationships.userId, userId)),
        this.db.select({ business: businesses.name, role: businessMembers.role, since: businessMembers.createdAt }).from(businessMembers).innerJoin(businesses, eq(businesses.id, businessMembers.businessId)).where(eq(businessMembers.userId, userId)),
        this.db.select({ device: sessions.deviceName, ip: sessions.ip, createdAt: sessions.createdAt, lastUsedAt: sessions.lastUsedAt, revokedAt: sessions.revokedAt }).from(sessions).where(eq(sessions.userId, userId)),
        this.db.select({ kind: placeSuggestions.kind, proposal: placeSuggestions.proposal, note: placeSuggestions.note, photos: placeSuggestions.photos, status: placeSuggestions.status, createdAt: placeSuggestions.createdAt }).from(placeSuggestions).where(eq(placeSuggestions.userId, userId)),
        this.db.select({ provider: userIdentities.provider, label: userIdentities.label, linkedAt: userIdentities.createdAt }).from(userIdentities).where(eq(userIdentities.userId, userId)),
        this.db
          .select({ number: deliveryTasks.number, type: deliveryTasks.type, status: deliveryTasks.status, pickup: deliveryTasks.pickup, dropoff: deliveryTasks.dropoff, description: deliveryTasks.itemDescription, notes: deliveryTasks.notes, fee: deliveryTasks.fee, rating: deliveryTasks.rating, comment: deliveryTasks.ratingComment, createdAt: deliveryTasks.createdAt })
          .from(deliveryTasks)
          .where(eq(deliveryTasks.requesterId, userId))
          .orderBy(desc(deliveryTasks.id)),
        this.db.select({ body: deliveryMessages.body, photoUrl: deliveryMessages.photoUrl, createdAt: deliveryMessages.createdAt }).from(deliveryMessages).where(eq(deliveryMessages.senderId, userId)),
        this.db.select({ status: couriers.status, vehicle: couriers.vehicle, plate: couriers.plate, photoUrl: couriers.photoUrl, trips: couriers.trips, lat: couriers.lat, lng: couriers.lng, lastSeenAt: couriers.lastSeenAt, createdAt: couriers.createdAt }).from(couriers).where(eq(couriers.userId, userId)),
        this.db.select({ label: userAddresses.label, place: userAddresses.place, createdAt: userAddresses.createdAt }).from(userAddresses).where(eq(userAddresses.userId, userId)),
        this.db.select({ points: loyaltyAccounts.points, plusSince: loyaltyAccounts.plusSince, plusUntil: loyaltyAccounts.plusUntil, plusAutoRenew: loyaltyAccounts.plusAutoRenew }).from(loyaltyAccounts).where(eq(loyaltyAccounts.userId, userId)),
        this.db.select({ points: pointEntries.points, kind: pointEntries.kind, memo: pointEntries.memo, createdAt: pointEntries.createdAt }).from(pointEntries).where(eq(pointEntries.userId, userId)),
      ]);

    const items = myOrders.length
      ? await this.db
          .select({ orderId: orderItems.orderId, name: orderItems.name, quantity: orderItems.quantity, unitPrice: orderItems.unitPrice })
          .from(orderItems)
          .where(inArray(orderItems.orderId, myOrders.map((o) => o.id)))
      : [];

    return {
      exportedAt: new Date().toISOString(),
      notice: 'نسخة من بياناتك الشخصية لدى منصة داري. احفظها في مكان آمن.',
      profile: { ...toProfile(user), createdAt: user.createdAt },
      orders: myOrders.map(({ id, ...o }) => ({ ...o, items: items.filter((i) => i.orderId === id).map(({ orderId: _, ...i }) => i) })),
      bookings: myBookings,
      tickets: myTickets,
      serviceRequests: myServiceRequests,
      jobApplications: myApplications,
      viewingRequests: myViewings,
      reviews: myReviews,
      favorites: myFavorites,
      notifications: myNotifications,
      merchantConsents: myConsents,
      businessMemberships: myMemberships,
      devices: mySessions,
      mapSuggestions: mySuggestions,
      linkedAccounts: myIdentities,
      deliveries: myDeliveries,
      deliveryMessages: myMessages,
      courierProfile: myCourier[0] ?? null,
      savedAddresses: myAddresses,
      loyalty: myLoyalty[0] ?? null,
      points: myPoints,
    };
  }

  async deleteAccount(userId: string, ip?: string): Promise<{ deleted: true }> {
    return this.db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
      if (!user || user.deletedAt) throw new NotFoundError('المستخدم');

      if (isStaff(user)) {
        throw new ConflictError('حسابات فريق المنصة تُغلق من قبل الإدارة: اطلب من المدير إزالة دورك أولاً', 'STAFF_ACCOUNT');
      }
      const [owned] = await tx
        .select({ name: businesses.name })
        .from(businessMembers)
        .innerJoin(businesses, eq(businesses.id, businessMembers.businessId))
        .where(and(eq(businessMembers.userId, userId), eq(businessMembers.role, 'owner')))
        .limit(1);
      if (owned) {
        throw new ConflictError(`أنت مالك «${owned.name}». انقل الملكية أو أغلق النشاط قبل حذف الحساب`, 'OWNS_BUSINESS');
      }
      const [openOrder] = await tx
        .select({ number: orders.number })
        .from(orders)
        .where(and(eq(orders.customerId, userId), inArray(orders.status, [...OPEN_ORDER])))
        .limit(1);
      if (openOrder) throw new ConflictError(`لديك طلب جارٍ (${openOrder.number}). انتظر اكتماله ثم احذف الحساب`, 'OPEN_ORDERS');
      const [openDelivery] = await tx
        .select({ id: deliveryTasks.id })
        .from(deliveryTasks)
        .where(and(or(eq(deliveryTasks.courierId, userId), eq(deliveryTasks.requesterId, userId)), inArray(deliveryTasks.status, [...OPEN_DELIVERY])))
        .limit(1);
      if (openDelivery) throw new ConflictError('لديك مهمة توصيل جارية. أكملها ثم احذف الحساب', 'OPEN_DELIVERIES');
      const [wallet] = await tx.select({ balance: walletAccounts.balance }).from(walletAccounts).where(and(eq(walletAccounts.ownerType, 'user'), eq(walletAccounts.ownerId, userId)));
      if (wallet && wallet.balance < 0) throw new ConflictError(`عليك لداري ${money(-wallet.balance)}. سدّدها ثم احذف الحساب`, 'OWES_MONEY');

      await tx
        .update(users)
        .set({ phone: `deleted:${userId}`, name: null, role: 'citizen', permissions: [], cityId: null, phoneVerifiedAt: null, deletedAt: sql`now()` })
        .where(eq(users.id, userId));
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await tx.update(sessions).set({ deviceName: null, ip: null }).where(eq(sessions.userId, userId));
      await tx.delete(userPasswords).where(eq(userPasswords.userId, userId));
      await tx.delete(userIdentities).where(eq(userIdentities.userId, userId));
      await tx.delete(deviceTokens).where(eq(deviceTokens.userId, userId));
      await tx.delete(favorites).where(eq(favorites.userId, userId));
      await tx.delete(notifications).where(eq(notifications.userId, userId));
      await tx.delete(customerRelationships).where(eq(customerRelationships.userId, userId));
      await tx.delete(businessMembers).where(eq(businessMembers.userId, userId));
      await tx.delete(jobApplications).where(eq(jobApplications.applicantId, userId));
      await tx.delete(placeSuggestions).where(eq(placeSuggestions.userId, userId));
      await tx.delete(deliveryMessages).where(eq(deliveryMessages.senderId, userId));
      await tx.delete(couriers).where(eq(couriers.userId, userId));
      await tx.delete(userAddresses).where(eq(userAddresses.userId, userId));
      await tx.delete(loyaltyAccounts).where(eq(loyaltyAccounts.userId, userId));
      await tx.delete(pointEntries).where(eq(pointEntries.userId, userId));
      await tx.update(viewingRequests).set({ phone: '', message: null }).where(eq(viewingRequests.requesterId, userId));

      // Reviews go too; keep each business's rating consistent with what remains.
      const reviewed = await tx.delete(reviews).where(eq(reviews.userId, userId)).returning({ businessId: reviews.businessId });
      for (const { businessId } of reviewed) {
        await tx
          .update(businesses)
          .set({
            ratingAvg: sql`coalesce((select avg(${reviews.rating}) from ${reviews} where ${reviews.businessId} = ${businessId}), 0)`,
            ratingCount: sql`(select count(*) from ${reviews} where ${reviews.businessId} = ${businessId})`,
          })
          .where(eq(businesses.id, businessId));
      }

      await this.audit.record(tx, { actorId: userId, action: 'user.deleted', entityType: 'user', entityId: userId, ip: ip ?? null });
      return { deleted: true as const };
    });
  }
}
