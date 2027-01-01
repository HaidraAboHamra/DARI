import type { OrderPayment } from './domain/commissions';
import type { DeliveryProvider } from './domain/delivery';
import type { DeliveryOffer } from './domain/order-pricing';
import type { VariantAttrs } from './domain/retail';
import type {
  ApplicationStatus,
  BusinessRole,
  BusinessStatus,
  ContentStatus,
  EmploymentType,
  FulfillmentType,
  Intent,
  OrderStatus,
  PlatformRole,
  SignInProvider,
  Vertical,
} from './enums';
import type { GeoPoint, Place } from './schemas/common';
import type { OpeningHours } from './schemas/business';
import type { OrderDelivery } from './types-delivery';
import type { CityEvent, PropertyListing } from './types-v2';
import type { MerchantService } from './domain/merchant-services';

/** Keyset-paginated list. `nextCursor` is null on the last page. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

export interface City {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  timezone: string;
}

export interface Area {
  id: string;
  cityId: string;
  slug: string;
  nameAr: string;
}

export interface Category {
  id: string;
  vertical: Vertical;
  slug: string;
  nameAr: string;
  parentId: string | null;
}

export interface UserProfile {
  id: string;
  phone: string;
  name: string | null;
  role: PlatformRole;
  /** Extra permissions granted to this person on top of their role (custom employees). */
  permissions: string[];
  cityId: string | null;
  /** The owner proved the number (code, Telegram or support). A password sign-up alone does not. */
  phoneVerified: boolean;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  /** `null`: another request just rotated it; keep the stored one. */
  refreshToken: string | null;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  user: UserProfile;
}

/** Ways to sign in that work right now; a button is shown only for these. */
export interface LoginMethods {
  password: true;
  /** One-time code: `null` while no channel can deliver it. */
  code: 'whatsapp' | 'sms' | 'test' | null;
  telegram: boolean;
  google: boolean;
  /** Dari's own number, for whoever cannot get in. */
  supportPhone: string | null;
}

/** What protects the caller's account (account page). */
export interface AccountSecurity {
  phoneVerified: boolean;
  hasPassword: boolean;
  identities: { provider: SignInProvider; label: string | null; linkedAt: string }[];
}

/** Outcome of a Telegram / Google round trip. */
export type ProviderResult =
  | { kind: 'signed_in'; tokens: AuthTokens; next: string }
  | { kind: 'linked'; provider: SignInProvider; next: string }
  /** The provider gave no phone number: the person types it once. */
  | { kind: 'needs_phone'; ticket: string; name: string | null; provider: SignInProvider; next: string }
  /** Started from the app: the web page hands this one-time code back to it. */
  | { kind: 'handoff'; code: string };

/** An open invitation to the staff area, as the staff page lists it. */
export interface StaffInvite {
  id: string;
  name: string;
  role: PlatformRole;
  permissions: string[];
  expiresAt: string;
}
/** A new invitation: its secret is shown this once. */
export interface NewStaffInvite extends StaffInvite {
  token: string;
}
/** What the invited person sees before joining. */
export interface InviteView {
  name: string;
  role: PlatformRole;
}

export interface RecoveryCode {
  code: string;
  expiresInMinutes: number;
}

export interface BusinessSummary {
  id: string;
  slug: string;
  name: string;
  vertical: Vertical;
  categoryName: string | null;
  areaName: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  ratingAvg: number;
  ratingCount: number;
  isVerified: boolean;
  isFeatured: boolean;
  acceptsOrders: boolean;
  /** Delivery fee to the requesting customer (distance-priced when their location is known). */
  deliveryFee: number;
  /** Road km to the customer, when their location was given. */
  distanceKm: number | null;
  /** False when the customer is beyond the city's delivery radius. */
  deliverable: boolean;
  /** Typical preparation time in minutes; ETA ≈ prep + local delivery. */
  prepMinutes: number;
  /** Minimum order subtotal; 0 = none. */
  minOrder: number;
  /** The shop pays the delivery of orders from this amount up. */
  freeDeliveryOver: number | null;
  /** Takes orders right now: inside its weekly hours, or it gave none. */
  isOpen: boolean;
}

export interface BusinessDetail extends BusinessSummary {
  cityId: string;
  categoryId: string | null;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  location: GeoPoint | null;
  openingHours: OpeningHours;
  /** Business-specific delivery fee override; null means the city default applies. */
  ownDeliveryFee: number | null;
  /** Who normally brings its orders. */
  deliveryBy: DeliveryProvider;
  status: BusinessStatus;
  createdAt: string;
}

/** A shop as its own team opens it. */
export interface OwnBusiness extends BusinessDetail {
  role: BusinessRole | 'admin';
  /** What its plan and add-ons give it now. */
  services: MerchantService[];
}

export interface Membership {
  business: BusinessSummary & { status: BusinessStatus };
  role: BusinessRole;
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  section: string | null;
  price: number;
  /** The price before the offer (null = no offer). */
  compareAt: number | null;
  imageUrl: string | null;
  isAvailable: boolean;
  stock: number | null;
  sortOrder: number;
  options: ProductOptionGroup[];
  isFeatured: boolean;
  /** Pinned by the merchant or among the most ordered recently. */
  isPopular: boolean;
  /** A size × colour child of `parentId` (sold, stocked and scanned on its own). */
  parentId: string | null;
  variant: VariantAttrs | null;
  /** On a parent: its children. A parent itself is never sold; the buyer picks one. */
  variants: ProductVariant[];
}

export interface ProductVariant extends VariantAttrs {
  id: string;
  price: number;
  compareAt: number | null;
  stock: number | null;
  isAvailable: boolean;
  /** Its shelf barcode (merchant views only), for printed labels. */
  barcode?: string | null;
}

export interface ProductOptionChoice {
  id: string;
  name: string;
  /** Added to the product price. */
  price: number;
}

export interface ProductOptionGroup {
  id: string;
  name: string;
  min: number;
  max: number;
  choices: ProductOptionChoice[];
}

/** Snapshot of a chosen option on an order line. */
export interface OrderItemOption {
  group: string;
  choice: string;
  price: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  /** Product price plus chosen options. */
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  options: OrderItemOption[];
  note: string | null;
}

export interface Order {
  id: string;
  number: string;
  businessId: string;
  businessName: string;
  businessSlug: string;
  customerId: string;
  customerName: string | null;
  status: OrderStatus;
  fulfillment: FulfillmentType;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  /** Why the delivery was free or cheaper. */
  deliveryOffer: DeliveryOffer | null;
  discount: number;
  total: number;
  currency: string;
  /** Cash on delivery or Dari wallet. */
  payment: OrderPayment;
  /** Dari's commission, set when the order completes. */
  commission: number;
  /** Who brings it. */
  deliveryBy: DeliveryProvider;
  /** Ordered ahead for this time (null = as soon as possible). */
  scheduledFor: string | null;
  address: Place | null;
  notes: string | null;
  /** Null until the shop accepts, and for orders picked up at the shop. */
  delivery: OrderDelivery | null;
  /** The customer proved they own this number; shops call the others before preparing. */
  customerVerified: boolean;
  customerPhone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Job {
  id: string;
  title: string;
  description: string;
  employmentType: EmploymentType;
  salaryMin: number | null;
  salaryMax: number | null;
  businessName: string | null;
  areaName: string | null;
  contactPhone: string | null;
  publishedAt: string;
  expiresAt: string | null;
}

export interface JobApplication {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  createdAt: string;
}

export interface Article {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: string | null;
  coverUrl: string | null;
  status: ContentStatus;
  publishedAt: string | null;
  /** Where the story happens, for the city map. */
  location: GeoPoint | null;
}

export interface Review {
  id: string;
  rating: number;
  quality: number | null;
  commitment: number | null;
  interaction: number | null;
  body: string | null;
  authorName: string | null;
  createdAt: string;
}

export type SearchHit =
  | { kind: 'business'; score: number; item: BusinessSummary }
  | { kind: 'product'; score: number; item: Product & { businessSlug: string; businessName: string } }
  | { kind: 'job'; score: number; item: Job }
  | { kind: 'article'; score: number; item: Article }
  | { kind: 'event'; score: number; item: CityEvent }
  | { kind: 'listing'; score: number; item: PropertyListing };

export interface SearchResponse {
  searchId: string;
  query: string;
  intent: { intent: Intent; vertical: Vertical | null; confidence: number; urgency: boolean };
  total: number;
  hits: SearchHit[];
}

export interface DemandInsight {
  normalizedQuery: string;
  searches: number;
  zeroResults: number;
  vertical: Vertical | null;
  lastSearchedAt: string;
}

export interface CityKpis {
  activeBusinesses: number;
  searches7d: number;
  zeroResultRate7d: number;
  orders7d: number;
  completedNeeds7d: number;
  gmv7d: number;
}
