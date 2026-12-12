import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import {
  type AssignSeatsInput,
  assignSeatsSchema,
  type EventSeating,
  type EventSeatingAdmin,
  type LayoutFromTemplateInput,
  layoutFromTemplateSchema,
  type SaveVenueLayoutInput,
  saveVenueLayoutSchema,
  type SetEventSeatingInput,
  setEventSeatingSchema,
  type VenueLayout,
} from '@dari/contracts';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { SeatingService } from './seating.service';

/** The business' library of drawn plans (halls, buses, dining rooms). */
@Controller({ path: 'merchant/businesses/:id/layouts', version: '1' })
export class LayoutsController {
  constructor(private readonly seating: SeatingService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<VenueLayout[]> {
    return this.seating.layouts(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(saveVenueLayoutSchema)) body: SaveVenueLayoutInput): Promise<VenueLayout> {
    return this.seating.create(user, id, body);
  }

  @Post('from-template')
  fromTemplate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(layoutFromTemplateSchema)) body: LayoutFromTemplateInput): Promise<VenueLayout> {
    return this.seating.fromTemplate(user, id, body);
  }

  @Get(':layoutId')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('layoutId', ParseUUIDPipe) layoutId: string): Promise<VenueLayout> {
    return this.seating.layout(user, id, layoutId);
  }

  @Put(':layoutId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('layoutId', ParseUUIDPipe) layoutId: string,
    @Body(zod(saveVenueLayoutSchema)) body: SaveVenueLayoutInput,
  ): Promise<VenueLayout> {
    return this.seating.update(user, id, layoutId, body);
  }

  @Delete(':layoutId')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('layoutId', ParseUUIDPipe) layoutId: string): Promise<void> {
    return this.seating.remove(user, id, layoutId);
  }
}

/** Seats of one event. */
@Controller({ path: 'events/:id', version: '1' })
export class EventSeatsController {
  constructor(private readonly seating: SeatingService) {}

  @Public()
  @Get('seats')
  seats(@Param('id', ParseUUIDPipe) id: string): Promise<EventSeating> {
    return this.seating.eventSeating(id);
  }

  @Get('seating')
  admin(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<EventSeatingAdmin> {
    return this.seating.eventSeatingAdmin(user, id);
  }

  @Put('seating')
  set(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(setEventSeatingSchema)) body: SetEventSeatingInput): Promise<EventSeatingAdmin> {
    return this.seating.setEventSeating(user, id, body);
  }

  @Post('seats')
  @HttpCode(200)
  assign(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(assignSeatsSchema)) body: AssignSeatsInput): Promise<EventSeatingAdmin> {
    return this.seating.assign(user, id, body);
  }
}
