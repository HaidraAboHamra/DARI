# Blueprint coverage

How the code maps to the *Salamiyah City OS Master Blueprint* and the
*Revenue-First* financial document. ✅ built and tested · 🟡 partial · ⬜ not built.

## MVP-1 — Directory, search, profiles, news, jobs, marketplace, delivery
| Item | Status | Where |
|---|---|---|
| City/area/category model, multi-city ready | ✅ | `infrastructure/database/schema/geo.ts` |
| Directory, verification queue, public pages (SEO, share), city map | ✅ | `modules/directory`, `web/(site)/b`, `web/(site)/map` |
| Universal search: dialect intent engine, typo tolerance, stemming, zero-result intelligence | ✅ | `modules/search`, `modules/insights` |
| Phone OTP accounts (SMS / WhatsApp adapters), profiles | ✅ | `modules/auth`, `modules/users` |
| News + editor | ✅ | `modules/news`, `web/(site)/editor` |
| Jobs + applications | ✅ | `modules/jobs` |
| Marketplace: catalog, cart, orders (COD), stock, coupons, reorder | ✅ | `modules/catalog`, `modules/orders`, `modules/marketing` |
| Food ordering v2: item options (size/extras/spice), kitchen notes, minimum order, prep-time ETA, «الأكثر طلباً», city offers, open-now | ✅ | `domain/product-options.ts`, `domain/cart.ts`, `app/food`, `components/food` |
| Delivery for anything + courier board, earnings | ✅ | `modules/delivery`, `web/(site)/courier` |
| Event tracking (search → click → action) | ✅ | `modules/analytics` |

## MVP-2 — Merchant OS, CRM, Customer Connect, Booking
| Item | Status | Notes |
|---|---|---|
| Live orders, catalog, CSV import, images, settings | ✅ | `web/merchant` |
| Team & RBAC (8 roles), audit log | ✅ | `business-permissions.ts`, `audit_logs` |
| CRM: segments, revenue, top products, smart alerts | ✅ | `modules/insights` |
| Customer Connect (QR/link opt-in, revoke) + broadcasts | ✅ | `modules/marketing`, `web/(site)/connect` |
| Booking engine (doctors, courts, hotels, farms) | ✅ | `modules/bookings` |
| Multi-branch, per-branch stock, warehouse transfers | ⬜ | Model `branches` + `branch_stock` when the first multi-branch merchant signs |
| Customer CSV import | ⬜ | Deliberately replaced by consented QR/link joining (blueprint §8.1 privacy) |

## MVP-3 / MVP-4
| Item | Status |
|---|---|
| Provider OS: request → quotes → assignment → progress → review | ✅ |
| Hotels & seasonal farms (nightly booking), real estate with leads | ✅ |
| Events & trips with seats, QR tickets, check-in | ✅ |
| City Intelligence: KPIs, demand, zero results, opportunity engine | ✅ |
| AI City Assistant (grounded; Claude optional) + merchant smart insights | ✅ |
| Monetization: plans & limits, manual payment recording, featured placement, coupons | ✅ |
| Team profit sharing: departments & shares, tasks with points and approval, income/expense ledger (automatic subscription income), monthly close, payouts, CSV export (`/admin/team`, `/team`) | ✅ | `modules/team` |
| Realtime updates (SSE) | ✅ |
| Online card / e-wallet payments | ⬜ — cash on delivery + manually recorded transfers today; add a payment-provider port when a Syrian provider is chosen |
| Native push notifications (FCM/APNs via Expo) | ✅ — `PushGateway` port, device registry, dead-token cleanup (`PUSH_PROVIDER=expo`) |
| Native iOS/Android app | ✅ — `apps/mobile` (Expo): citizen, merchant live orders, courier board; shares `@dari/contracts` |
| Precise customer location (GPS + map pin) and distance-based delivery pricing set by admins | ✅ — `domain/delivery-pricing.ts`, `/admin` «تسعير التوصيل» |
| Live 3D city map (businesses, events, property, news) on web and app «استكشف» | ✅ — `/v1/map/layers`, `components/map/city-map-3d.tsx` (MapLibre + OpenFreeMap) |
| City guide map: pharmacies and landmarks, open now, nearest, offline copy in the app | ✅ phase 1 — `/v1/map/places`, `components/map/guide`, `lib/places` (next: suggestions, web offline) |
| Tourist guide: landmark pages with sources and photo credits, routes on the map, link previews | ✅ phase 2 — `/v1/guide`, `app/(site)/guide` (next: suggestions and the admin forms, then web offline) |
| Zone-based dispatch / courier live tracking / PostGIS nearest search | ⬜ — pull-based board today (ARCHITECTURE §7) |
| Seasonal marketplace collections (olive season, Eid) | 🟡 — expressible through categories, events and jobs; no dedicated "season" entity |
| Custom domains for merchant websites | ⬜ — every business has a shareable page + QR today |
| Paid merchant services sold by subscription (coupons, CRM, Excel import, broadcasts, smart insights, ticketing, featured) — plan or add-on, requested by the merchant, activated from the admin panel | ✅ — `domain/merchant-services.ts`, `modules/billing`, «باقتي والخدمات» |
| Precise staff permissions (ops, sales, finance, support, moderator, editor, courier) | ✅ — `domain/platform-permissions.ts` |
| Admin panel in the phone app (dashboard, merchants, subscription requests, users & roles, finance, insights, audit) | ✅ — `apps/mobile/app/admin` |
| Salamiyah directory map, self-hosted tiles (works without external map servers) | ✅ — `apps/web/public/map`, `scripts/fetch-map-assets.py` |

## Production readiness checklist
Step-by-step: **[LAUNCH.md](LAUNCH.md)**.
- [x] Production installer: separate stack, HTTPS (Let's Encrypt), no demo data, first admin (`DARI_MODE=production`)
- [x] Boot guards: no dev OTP code, real SMS provider required in production
- [x] Nightly database + media backups, 14-day retention (`deploy/vps/backup.sh`)
- [x] Privacy policy, terms, in-app and web account deletion, data export
- [x] Signed Android release workflow (.aab for Play + .apk) — `.github/workflows/release-mobile.yml`
- [ ] Choose and configure the SMS/WhatsApp OTP provider (adapters exist)
- [ ] Legal review of `domain/legal.ts` (Syrian personal data law No. 12 of 2024)
- [ ] Upload keystore + Play Console listing; iOS build when an Apple account exists
- [ ] Copy backups off the server; rehearse a restore once
- [ ] Object storage bucket + CDN (`STORAGE_DRIVER=s3`) and managed Postgres when traffic grows
- [ ] Error tracking (Sentry) and alerts on `/metrics`
- [ ] Field validation of prices/fees
