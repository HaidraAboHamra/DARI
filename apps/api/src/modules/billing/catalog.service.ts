import { Injectable } from '@nestjs/common';
import { type BillingCatalog, type BillingCatalogInput, type BundleDef, DEFAULT_BILLING_CATALOG, MERCHANT_SERVICE_INFO, type MerchantService, PLANS, type PlanId, type ProductPrice, priceFor } from '@dari/contracts';
import { NotFoundError } from '../../common/errors/app-error';
import { SettingsService } from '../platform/settings.service';

const KEY = 'billing-catalog';

/** One sellable thing, as the billing flow sees it. */
export type BillableItem = { plan: Exclude<PlanId, 'free'>; service?: undefined; bundleId?: undefined } | { service: MerchantService; plan?: undefined; bundleId?: undefined } | { bundleId: string; plan?: undefined; service?: undefined };

/**
 * The price catalogue, set by staff. Stored as a platform setting, so every change lands in the
 * audit log with the value before it — the price history the subscription centre shows.
 */
@Injectable()
export class CatalogService {
  constructor(private readonly settings: SettingsService) {}

  async get(): Promise<BillingCatalog> {
    const stored = await this.settings.get<Partial<BillingCatalog>>(KEY, {});
    // Per-product merge: a service added to the code later still gets its default card.
    return {
      plans: { ...DEFAULT_BILLING_CATALOG.plans, ...stored.plans },
      services: { ...DEFAULT_BILLING_CATALOG.services, ...stored.services },
      bundles: stored.bundles ?? DEFAULT_BILLING_CATALOG.bundles,
    };
  }

  async set(input: BillingCatalogInput, actorId: string): Promise<BillingCatalog> {
    await this.settings.set(KEY, input, actorId);
    return this.get();
  }

  bundle(catalog: BillingCatalog, id: string): BundleDef {
    const bundle = catalog.bundles.find((b) => b.id === id);
    if (!bundle) throw new NotFoundError('الحزمة');
    return bundle;
  }

  card(catalog: BillingCatalog, item: BillableItem): ProductPrice {
    if (item.plan) return catalog.plans[item.plan];
    if (item.service) return catalog.services[item.service];
    return this.bundle(catalog, item.bundleId!);
  }

  quote(catalog: BillingCatalog, item: BillableItem, months: number): number {
    return priceFor(this.card(catalog, item), months);
  }

  label(catalog: BillingCatalog, item: { plan?: PlanId | null; service?: MerchantService | null; bundleId?: string | null }): string {
    if (item.plan) return `باقة «${PLANS[item.plan].nameAr}»`;
    if (item.service) return `خدمة «${MERCHANT_SERVICE_INFO[item.service].nameAr}»`;
    const bundle = catalog.bundles.find((b) => b.id === item.bundleId);
    return bundle ? `«${bundle.nameAr}»` : `حزمة «${item.bundleId}»`;
  }
}
