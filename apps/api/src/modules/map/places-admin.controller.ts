import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type AdminPlacesQuery,
  adminPlacesQuerySchema,
  type ApproveSuggestionInput,
  approveSuggestionSchema,
  type DutyQuery,
  dutyQuerySchema,
  type RejectSuggestionInput,
  rejectSuggestionSchema,
  type SaveDutyInput,
  saveDutySchema,
  type SavePlaceInput,
  savePlaceSchema,
  type SuggestionsQuery,
  suggestionsQuerySchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { PlacesAdminService } from './places-admin.service';
import { SuggestionsService } from './suggestions.service';

const cityQuery = z.object({ city: z.string().trim().min(2).max(60) });
type CityQuery = z.infer<typeof cityQuery>;

@RequirePermission('places.manage')
@Controller({ path: 'admin/map', version: '1' })
export class PlacesAdminController {
  constructor(
    private readonly places: PlacesAdminService,
    private readonly suggestions: SuggestionsService,
  ) {}

  @Get('suggestions')
  listSuggestions(@Query(zod(suggestionsQuerySchema)) q: SuggestionsQuery) {
    return this.suggestions.list(q);
  }

  @Get('suggestions/count')
  count(@Query(zod(cityQuery)) q: CityQuery) {
    return this.suggestions.pendingCount(q.city);
  }

  @Get('suggestions/:id')
  suggestion(@Param('id', ParseUUIDPipe) id: string) {
    return this.suggestions.one(id);
  }

  @Post('suggestions/:id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(approveSuggestionSchema)) body: ApproveSuggestionInput) {
    return this.suggestions.approve(user, id, body);
  }

  @Post('suggestions/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(rejectSuggestionSchema)) body: RejectSuggestionInput) {
    return this.suggestions.reject(user, id, body.reason);
  }

  @Get('duty')
  duty(@Query(zod(dutyQuerySchema)) q: DutyQuery) {
    return this.places.duty(q);
  }

  @Put('duty')
  saveDuty(@CurrentUser() user: AuthUser, @Body(zod(saveDutySchema)) body: SaveDutyInput) {
    return this.places.saveDuty(user, body);
  }

  @Get('places')
  list(@Query(zod(adminPlacesQuerySchema)) q: AdminPlacesQuery) {
    return this.places.list(q);
  }

  @Post('places')
  create(@CurrentUser() user: AuthUser, @Query(zod(cityQuery)) q: CityQuery, @Body(zod(savePlaceSchema)) body: SavePlaceInput) {
    return this.places.create(user, q.city, body);
  }

  @Get('places/:id')
  one(@Param('id', ParseUUIDPipe) id: string) {
    return this.places.one(id);
  }

  @Patch('places/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(savePlaceSchema)) body: SavePlaceInput) {
    return this.places.update(user, id, body);
  }

  @Delete('places/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.places.remove(user, id);
  }
}
