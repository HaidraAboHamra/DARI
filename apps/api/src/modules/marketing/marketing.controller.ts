import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type CityOffer,
  type Connection,
  type Coupon,
  type CreateBroadcastInput,
  createBroadcastSchema,
  type CreateCouponInput,
  createCouponSchema,
  type Deal,
  type Favorite,
  type FavoriteInput,
  favoriteSchema,
  validateCouponSchema,
  VERTICALS,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { MarketingService } from './marketing.service';

const cityOffersQuery = z.object({
  city: z.string().trim().min(2).max(60),
  vertical: z.enum(VERTICALS).optional(),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});

const dealsQuery = cityOffersQuery.omit({ vertical: true });
const activeBody = z.object({ isActive: z.boolean() });

@Controller({ version: '1' })
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}


  @Post('businesses/:id/connect')
  @HttpCode(204)
  connect(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.marketing.connect(user, id);
  }

  @Delete('businesses/:id/connect')
  @HttpCode(204)
  disconnect(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.marketing.disconnect(user, id);
  }

  @Get('me/connections')
  connections(@CurrentUser() user: AuthUser): Promise<Connection[]> {
    return this.marketing.connections(user);
  }

  /** City-wide offer banners (e.g. the food home). */
  @Public()
  @Get('offers')
  cityOffers(@Query(zod(cityOffersQuery)) q: z.infer<typeof cityOffersQuery>): Promise<CityOffer[]> {
    return this.marketing.cityOffers(q.city, q.vertical, q.limit);
  }

  @Public()
  @Get('businesses/:id/offers')
  offers(@Param('id', ParseUUIDPipe) id: string): Promise<Coupon[]> {
    return this.marketing.publicOffers(id);
  }

  @Post('coupons/preview')
  @HttpCode(200)
  preview(@CurrentUser() user: AuthUser, @Body(zod(validateCouponSchema)) body: z.infer<typeof validateCouponSchema>) {
    return this.marketing.previewCoupon(user, body.businessId, body.code, body.subtotal);
  }

  /** Dari's own codes, good at every shop. */
  @Public()
  @Get('codes')
  codes(): Promise<Coupon[]> {
    return this.marketing.publicCodes();
  }

  @Public()
  @Get('deals')
  deals(@Query(zod(dealsQuery)) q: z.infer<typeof dealsQuery>): Promise<Deal[]> {
    return this.marketing.deals(q.city, q.limit);
  }

  @RequirePermission('marketing.manage')
  @Get('admin/codes')
  dariCodes(): Promise<Coupon[]> {
    return this.marketing.dariCodes();
  }

  @RequirePermission('marketing.manage')
  @Post('admin/codes')
  createDariCode(@CurrentUser() user: AuthUser, @Body(zod(createCouponSchema)) body: CreateCouponInput): Promise<Coupon> {
    return this.marketing.createDariCode(user, body);
  }

  @RequirePermission('marketing.manage')
  @Patch('admin/codes/:id')
  @HttpCode(204)
  switchDariCode(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(activeBody)) body: z.infer<typeof activeBody>): Promise<void> {
    return this.marketing.setDariCodeActive(user, id, body.isActive);
  }

  @Get('merchant/businesses/:id/audience')
  audience(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.marketing.audienceSize(user, id);
  }

  @Get('merchant/businesses/:id/broadcasts')
  broadcasts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.marketing.listBroadcasts(user, id);
  }

  @Post('merchant/businesses/:id/broadcasts')
  broadcast(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createBroadcastSchema)) body: CreateBroadcastInput) {
    return this.marketing.broadcast(user, id, body);
  }

  @Get('merchant/businesses/:id/coupons')
  coupons(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Coupon[]> {
    return this.marketing.listCoupons(user, id);
  }

  @Post('merchant/businesses/:id/coupons')
  createCoupon(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createCouponSchema)) body: CreateCouponInput): Promise<Coupon> {
    return this.marketing.createCoupon(user, id, body);
  }

  @Patch('merchant/businesses/:id/coupons/:couponId')
  @HttpCode(204)
  toggleCoupon(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('couponId', ParseUUIDPipe) couponId: string,
    @Body(zod(activeBody)) body: z.infer<typeof activeBody>,
  ): Promise<void> {
    return this.marketing.setCouponActive(user, id, couponId, body.isActive);
  }

  @Get('me/favorites')
  favorites(@CurrentUser() user: AuthUser): Promise<Favorite[]> {
    return this.marketing.listFavorites(user);
  }

  @Get('me/favorites/check')
  isFavorite(@CurrentUser() user: AuthUser, @Query(zod(favoriteSchema)) q: FavoriteInput): Promise<{ favorite: boolean }> {
    return this.marketing.isFavorite(user, q).then((favorite) => ({ favorite }));
  }

  @Put('me/favorites')
  @HttpCode(204)
  addFavorite(@CurrentUser() user: AuthUser, @Body(zod(favoriteSchema)) body: FavoriteInput): Promise<void> {
    return this.marketing.addFavorite(user, body);
  }

  @Delete('me/favorites')
  @HttpCode(204)
  removeFavorite(@CurrentUser() user: AuthUser, @Body(zod(favoriteSchema)) body: FavoriteInput): Promise<void> {
    return this.marketing.removeFavorite(user, body);
  }
}
