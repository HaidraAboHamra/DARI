import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  type AdminDriver,
  type AdminRide,
  type AdminRidesSummary,
  type ChatMessage,
  type ChatMessageInput,
  chatMessageSchema,
  type CursorQuery,
  cursorQuerySchema,
  type DriverApplyInput,
  driverApplySchema,
  type DriverHome,
  type DriverPingInput,
  driverPingSchema,
  type DriverReviewInput,
  driverReviewSchema,
  driversQuerySchema,
  type DriverSubscribeInput,
  driverSubscribeSchema,
  type Page,
  type Ride,
  type RideAdvanceInput,
  rideAdvanceSchema,
  type RideCancelInput,
  rideCancelSchema,
  type RideQuote,
  type RideQuoteInput,
  rideQuoteSchema,
  type RideRateInput,
  rideRateSchema,
  type RideRequestInput,
  rideRequestSchema,
  type RideSettings,
  rideSettingsSchema,
  type RideShare,
  ridesQuerySchema,
} from '@dari/contracts';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { RidesService } from './rides.service';

const id = new ParseUUIDPipe();

/** «وصّلني» for riders: price, request, follow, talk, cancel, rate, SOS, share. */
@Controller({ path: 'rides', version: '1' })
export class RidesController {
  constructor(private readonly rides: RidesService) {}

  @Post('quote')
  @HttpCode(200)
  quote(@CurrentUser() user: AuthUser, @Body(zod(rideQuoteSchema)) body: RideQuoteInput): Promise<RideQuote> {
    return this.rides.quote(user, body);
  }

  @Post()
  request(@CurrentUser() user: AuthUser, @Body(zod(rideRequestSchema)) body: RideRequestInput): Promise<Ride> {
    return this.rides.request(user, body);
  }

  @Get('upcoming')
  upcoming(@CurrentUser() user: AuthUser): Promise<Ride[]> {
    return this.rides.upcoming(user);
  }

  @Get('current')
  async current(@CurrentUser() user: AuthUser): Promise<{ ride: Ride | null }> {
    return { ride: await this.rides.current(user) };
  }

  @Get()
  history(@CurrentUser() user: AuthUser, @Query(zod(cursorQuerySchema)) q: CursorQuery): Promise<Page<Ride>> {
    return this.rides.history(user, 'rider', q.cursor, q.limit);
  }

  @Public()
  @Get('share/:token')
  shared(@Param('token') token: string): Promise<RideShare> {
    return this.rides.shared(token);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string): Promise<Ride> {
    return this.rides.get(user, rideId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string, @Body(zod(rideCancelSchema)) body: RideCancelInput): Promise<Ride> {
    return this.rides.cancel(user, rideId, body.reason);
  }

  @Post(':id/rate')
  @HttpCode(200)
  rate(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string, @Body(zod(rideRateSchema)) body: RideRateInput): Promise<Ride> {
    return this.rides.rate(user, rideId, body);
  }

  @Get(':id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string): Promise<ChatMessage[]> {
    return this.rides.messages(user, rideId);
  }

  @Post(':id/messages')
  @HttpCode(200)
  say(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string, @Body(zod(chatMessageSchema)) body: ChatMessageInput): Promise<ChatMessage[]> {
    return this.rides.say(user, rideId, body);
  }

  @Post(':id/sos')
  @HttpCode(200)
  sos(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string): Promise<{ police: string; ambulance: string }> {
    return this.rides.sos(user, rideId);
  }
}

/** «وضع السائق»: join, go online, take offers, drive the trip, subscribe. */
@Controller({ path: 'driver', version: '1' })
export class DriverController {
  constructor(private readonly rides: RidesService) {}

  @Get()
  home(@CurrentUser() user: AuthUser): Promise<DriverHome> {
    return this.rides.home(user);
  }

  @Post('apply')
  @HttpCode(200)
  apply(@CurrentUser() user: AuthUser, @Body(zod(driverApplySchema)) body: DriverApplyInput): Promise<DriverHome> {
    return this.rides.apply(user, body);
  }

  @Post('ping')
  @HttpCode(200)
  ping(@CurrentUser() user: AuthUser, @Body(zod(driverPingSchema)) body: DriverPingInput): Promise<{ online: boolean }> {
    return this.rides.ping(user, body);
  }

  @Post('offline')
  @HttpCode(200)
  offline(@CurrentUser() user: AuthUser): Promise<DriverHome> {
    return this.rides.goOffline(user);
  }

  @Post('subscribe')
  @HttpCode(200)
  subscribe(@CurrentUser() user: AuthUser, @Body(zod(driverSubscribeSchema)) body: DriverSubscribeInput): Promise<DriverHome> {
    return this.rides.subscribe(user, body);
  }

  @Get('rides')
  history(@CurrentUser() user: AuthUser, @Query(zod(cursorQuerySchema)) q: CursorQuery): Promise<Page<Ride>> {
    return this.rides.history(user, 'driver', q.cursor, q.limit);
  }

  @Post('rides/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string): Promise<Ride> {
    return this.rides.accept(user, rideId);
  }

  @Post('rides/:id/decline')
  @HttpCode(204)
  decline(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string): Promise<void> {
    return this.rides.decline(user, rideId);
  }

  @Post('rides/:id/advance')
  @HttpCode(200)
  advance(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string, @Body(zod(rideAdvanceSchema)) body: RideAdvanceInput): Promise<Ride> {
    return this.rides.advance(user, rideId, body);
  }
}

@Controller({ path: 'admin/rides', version: '1' })
export class AdminRidesController {
  constructor(private readonly rides: RidesService) {}

  @Get('summary')
  @RequirePermission('rides.view')
  summary(): Promise<AdminRidesSummary> {
    return this.rides.summary();
  }

  @Get()
  @RequirePermission('rides.view')
  list(@Query(zod(ridesQuerySchema.extend(cursorQuerySchema.shape))) q: z.infer<typeof ridesQuerySchema> & CursorQuery): Promise<Page<AdminRide>> {
    return this.rides.adminRides(q.status, q.cursor, q.limit);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission('rides.manage')
  cancel(@CurrentUser() user: AuthUser, @Param('id', id) rideId: string, @Body(zod(rideCancelSchema)) body: RideCancelInput): Promise<Ride> {
    return this.rides.cancel(user, rideId, body.reason, true);
  }

  @Get('drivers')
  @RequirePermission('rides.view')
  drivers(@Query(zod(driversQuerySchema)) q: z.infer<typeof driversQuerySchema>): Promise<AdminDriver[]> {
    return this.rides.drivers(q.status);
  }

  @Post('drivers/:userId/review')
  @HttpCode(200)
  @RequirePermission('rides.manage')
  review(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string, @Body(zod(driverReviewSchema)) body: DriverReviewInput): Promise<AdminDriver> {
    return this.rides.review(user, userId, body);
  }

  @Get('settings')
  @RequirePermission('rides.view')
  settings(): Promise<RideSettings> {
    return this.rides.rideSettings();
  }

  @Put('settings')
  @RequirePermission('rides.manage')
  save(@CurrentUser() user: AuthUser, @Body(zod(rideSettingsSchema)) body: RideSettings): Promise<RideSettings> {
    return this.rides.saveSettings(user, body);
  }
}
