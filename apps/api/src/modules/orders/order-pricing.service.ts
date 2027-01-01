import { Inject, Injectable } from '@nestjs/common';
import {
  type BusinessDetail,
  type CreateOrderInput,
  deliveryEta,
  deliveryTerms,
  type DeliveryTerms,
  type GeoPoint,
  type LoyaltySettings,
  nextOpening,
  optionErrorMessage,
  type OrderItemOption,
  type OrderPrice,
  type OrderQuote,
  type OrderQuoteInput,
  openStateAt,
  pointsFor,
  priceLine,
  priceOrder,
  VERTICAL_META,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppError, ConflictError } from '../../common/errors/app-error';
import { assertAhead, assertOpen } from '../../common/schedule';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { products } from '../../infrastructure/database/schema';
import { CitiesService, cityPricing, type CityRecord } from '../cities/cities.service';
import { BusinessesService } from '../directory/businesses.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { MarketingService, type UsableCoupon } from '../marketing/marketing.service';
import { LedgerService } from '../wallet/ledger.service';

type Item = CreateOrderInput['items'][number];

export interface PricedLine {
  item: Item;
  product: typeof products.$inferSelect;
  unitPrice: number;
  options: OrderItemOption[];
}

export interface PricedOrder {
  terms: DeliveryTerms | null;
  coupon: UsableCoupon | null;
  plus: LoyaltySettings['plus'] | null;
  price: OrderPrice;
}

/**
 * Prices a cart. The cart page's quote and the order itself both come through here, so the
 * customer is never charged anything they were not shown.
 */
@Injectable()
export class OrderPricingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly businesses: BusinessesService,
    private readonly cities: CitiesService,
    private readonly marketing: MarketingService,
    private readonly loyalty: LoyaltyService,
    private readonly ledger: LedgerService,
  ) {}

  /** Whether the shop takes an order for this time at all. */
  assertTaking(business: BusinessDetail, city: CityRecord, scheduledFor?: Date): void {
    if (!business.acceptsOrders) throw new ConflictError('هذا النشاط لا يستقبل الطلبات حالياً', 'ORDERS_DISABLED');
    if (!city.config.orderingVerticals.includes(business.vertical)) {
      throw new ConflictError(`الطلب غير متاح بعد لقطاع ${VERTICAL_META[business.vertical].labelAr}`, 'VERTICAL_DISABLED');
    }
    if (scheduledFor) assertAhead(scheduledFor);
    assertOpen(business, city.timezone, scheduledFor);
  }

  /** Each line at the shop's price now, options included: what the client says it costs is never used. */
  async lines(db: DbExecutor, businessId: string, items: Item[]): Promise<PricedLine[]> {
    const ids = items.map((i) => i.productId);
    const rows = await db
      .select()
      .from(products)
      .where(and(inArray(products.id, ids), eq(products.businessId, businessId), isNull(products.deletedAt)));
    const byId = new Map(rows.map((p) => [p.id, p]));
    // A shirt with sizes is bought as one of its sizes, never as the shirt itself.
    const [parent] = await db
      .select({ parentId: products.parentId })
      .from(products)
      .where(and(inArray(products.parentId, ids), isNull(products.deletedAt)))
      .limit(1);
    if (parent) throw new ConflictError('اختر المقاس واللون أولاً', 'VARIANT_REQUIRED', { productId: parent.parentId });

    return items.map((item) => {
      const product = byId.get(item.productId);
      if (!product || !product.isAvailable) {
        throw new ConflictError(product ? `«${product.name}» لم يعد متوفراً` : 'أحد المنتجات لم يعد متوفراً', 'PRODUCT_UNAVAILABLE', { productId: item.productId });
      }
      const priced = priceLine(product.price, product.options, item.choices);
      if (!priced.ok) {
        throw new ConflictError(`${product.name}: ${optionErrorMessage(priced.error)}`, 'INVALID_OPTIONS', { productId: product.id });
      }
      return { item, product, unitPrice: priced.unitPrice, options: priced.options };
    });
  }

  /** Every offer applied. Throws when the code cannot be used. */
  async price(db: DbExecutor, userId: string | null, business: BusinessDetail, city: CityRecord, subtotal: number, o: { delivery: boolean; to?: GeoPoint; couponCode?: string }): Promise<PricedOrder> {
    const terms = o.delivery ? deliveryTerms(business, cityPricing(city.config), o.to, subtotal) : null;
    const plus = terms ? await this.loyalty.plusOf(db, userId) : null;
    const coupon = o.couponCode ? await this.marketing.couponFor(db, userId, business.id, o.couponCode, subtotal) : null;
    const price = priceOrder({ subtotal, delivery: terms, coupon, plus });
    if (coupon?.kind === 'free_delivery' && price.deliveryOffer !== 'code') {
      throw new ConflictError(terms ? 'التوصيل مجاني أصلاً لهذا الطلب: احتفظ بالكود لطلب آخر' : 'هذا الكود للتوصيل، وأنت اخترت الاستلام من المحل', 'COUPON_NOT_NEEDED');
    }
    return { terms, coupon, plus, price };
  }

  assertSize(business: BusinessDetail, city: CityRecord, subtotal: number, terms: DeliveryTerms | null): void {
    if (subtotal < business.minOrder) {
      throw new ConflictError(`الحد الأدنى للطلب من ${business.name} هو ${money(business.minOrder, city.currency)}`, 'BELOW_MIN_ORDER', { minOrder: business.minOrder });
    }
    if (terms && !terms.deliverable) {
      throw new ConflictError(`عنوانك خارج نطاق توصيل ${business.name} (${terms.distanceKm} كم)`, 'OUT_OF_RANGE', { distanceKm: terms.distanceKm });
    }
  }

  /** The cart page's numbers, and the first thing that would stop the order. */
  async quote(user: AuthUser | null, input: OrderQuoteInput): Promise<OrderQuote> {
    const business = await this.businesses.getActiveById(input.businessId);
    const city = await this.cities.getById(business.cityId);
    const userId = user?.id ?? null;
    const delivery = input.fulfillment === 'delivery';
    let problem: OrderQuote['problem'] = null;
    let couponError: string | null = null;
    const reasonOf = (e: unknown): { code: string; message: string } => {
      if (e instanceof AppError) return { code: e.code, message: e.message };
      throw e;
    };
    const check = (rule: () => void) => {
      try {
        rule();
      } catch (e) {
        problem ??= reasonOf(e);
      }
    };

    check(() => this.assertTaking(business, city, input.scheduledFor));
    let lines: PricedLine[] = [];
    try {
      lines = await this.lines(this.db, business.id, input.items);
    } catch (e) {
      problem ??= reasonOf(e);
    }
    check(() => this.assertStock(lines));
    const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.item.quantity, 0);
    const where = { delivery, to: input.location };
    let priced: PricedOrder;
    try {
      priced = await this.price(this.db, userId, business, city, subtotal, { ...where, couponCode: input.couponCode });
    } catch (e) {
      couponError = reasonOf(e).message;
      priced = await this.price(this.db, userId, business, city, subtotal, where);
    }
    const { terms, coupon, plus, price } = priced;
    if (lines.length) check(() => this.assertSize(business, city, subtotal, terms));

    const [loyalty, wallet, codes] = await Promise.all([this.loyalty.terms(), userId ? this.ledger.balance(this.db, { user: userId }) : null, this.marketing.codesFor(userId, business.id, subtotal)]);
    const now = new Date();
    const open = openStateAt(business.openingHours, now, city.timezone) !== 'closed';
    const free = [business.freeDeliveryOver, plus?.freeFrom ?? null].filter((from): from is number => from !== null && from > subtotal);
    const ready = new Date(now.getTime() + business.prepMinutes * 60_000);
    return {
      subtotal,
      discount: price.discount,
      deliveryFee: price.deliveryFee,
      deliveryWas: price.deliveryWas,
      deliveryOffer: price.deliveryOffer,
      total: price.total,
      distanceKm: terms?.distanceKm ?? null,
      coupon: coupon && { code: coupon.code, title: coupon.title },
      couponError,
      addForFree: price.deliveryFee > 0 && free.length ? Math.min(...free) - subtotal : null,
      plusWouldSave: loyalty.plus.enabled && !plus && subtotal >= loyalty.plus.freeFrom ? Math.min(price.deliveryFee, loyalty.plus.maxPerOrder) : 0,
      codes: codes
        .filter((c) => c.kind !== 'free_delivery' || price.deliveryFee > 0 || price.deliveryOffer === 'code')
        .map(({ code, title, kind, value }) => ({ code, title, kind, value })),
      isOpen: open,
      opensAt: open ? null : (nextOpening(business.openingHours, now, city.timezone)?.toISOString() ?? null),
      openingHours: business.openingHours,
      etaMinutes: delivery ? deliveryEta({ status: 'requested', readyAt: ready, pickup: business.location, dropoff: input.location ?? null, courier: null, arrivedAt: null, now })! : business.prepMinutes,
      points: pointsFor(subtotal - price.discount, loyalty, plus !== null),
      walletBalance: wallet?.balance ?? null,
      problem,
    };
  }

  /** Stock is per product: lines that differ only by options share it. The order itself reserves it atomically. */
  private assertStock(lines: PricedLine[]): void {
    for (const [id, same] of Map.groupBy(lines, (l) => l.product.id)) {
      const { name, stock } = same[0]!.product;
      if (stock !== null && same.reduce((n, l) => n + l.item.quantity, 0) > stock) {
        throw new ConflictError(stock > 0 ? `بقي من «${name}» ${stock} فقط` : `نفد «${name}»`, 'OUT_OF_STOCK', { productId: id, available: stock });
      }
    }
  }
}
