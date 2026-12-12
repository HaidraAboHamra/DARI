import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  type AddDiningItemsInput,
  addDiningItemsSchema,
  type BumpInput,
  bumpSchema,
  type DiningCourse,
  type DiningFloor,
  type DiningRequest,
  type DiningSettingsInput,
  diningSettingsSchema,
  type DiningTab,
  fireCourseSchema,
  type GuestOrderInput,
  guestOrderSchema,
  guestRequestSchema,
  type KdsTicket,
  kdsQuerySchema,
  moveTabSchema,
  type OpenTabInput,
  openTabSchema,
  serveItemsSchema,
  type SettleTabInput,
  settleTabSchema,
  tableCodeSchema,
  type TableMenu,
  voidItemSchema,
} from '@dari/contracts';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { DiningService } from './dining.service';

/** Restaurant staff: floor, checks, kitchen display (docs/RESTAURANT.md). */
@Controller({ path: 'merchant/businesses/:id/dining', version: '1' })
export class DiningController {
  constructor(private readonly dining: DiningService) {}

  @Get('floor')
  floor(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<DiningFloor> {
    return this.dining.floor(user, id);
  }
  @Put('settings')
  settings(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(diningSettingsSchema)) body: DiningSettingsInput): Promise<DiningFloor> {
    return this.dining.saveSettings(user, id, body);
  }
  @Post('tables/:tableId/code')
  reissue(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tableId') tableId: string): Promise<{ code: string }> {
    return this.dining.reissueCode(user, id, tableId);
  }

  @Post('tabs')
  open(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(openTabSchema)) body: OpenTabInput): Promise<DiningTab> {
    return this.dining.openTab(user, id, body);
  }
  @Get('tabs/:tabId')
  tab(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string): Promise<DiningTab> {
    return this.dining.tab(user, id, tabId);
  }
  @Post('tabs/:tabId/items')
  add(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string, @Body(zod(addDiningItemsSchema)) body: AddDiningItemsInput): Promise<DiningTab> {
    return this.dining.addItems(user, id, tabId, body);
  }
  @Post('tabs/:tabId/fire')
  fire(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string, @Body(zod(fireCourseSchema)) body: { course: DiningCourse }): Promise<DiningTab> {
    return this.dining.fireCourse(user, id, tabId, body.course);
  }
  @Post('tabs/:tabId/items/:itemId/void')
  void(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('tabId', ParseUUIDPipe) tabId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body(zod(voidItemSchema)) body: { reason?: string },
  ): Promise<DiningTab> {
    return this.dining.voidItem(user, id, tabId, itemId, body.reason);
  }
  @Post('tabs/:tabId/serve')
  serve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string, @Body(zod(serveItemsSchema)) body: { itemIds: string[] }): Promise<DiningTab> {
    return this.dining.serve(user, id, tabId, body.itemIds);
  }
  @Post('tabs/:tabId/move')
  move(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string, @Body(zod(moveTabSchema)) body: { tableId: string }): Promise<DiningTab> {
    return this.dining.move(user, id, tabId, body.tableId);
  }
  @Post('tabs/:tabId/clear-request')
  clearRequest(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string): Promise<DiningTab> {
    return this.dining.clearRequest(user, id, tabId);
  }
  @Post('tabs/:tabId/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string): Promise<DiningTab> {
    return this.dining.cancel(user, id, tabId);
  }
  @Post('tabs/:tabId/settle')
  settle(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('tabId', ParseUUIDPipe) tabId: string, @Body(zod(settleTabSchema)) body: SettleTabInput): Promise<DiningTab> {
    return this.dining.settle(user, id, tabId, body);
  }

  @Get('kds')
  kds(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(kdsQuerySchema)) q: { station?: string }): Promise<{ active: KdsTicket[]; recent: KdsTicket[] }> {
    return this.dining.kds(user, id, q.station);
  }
  @Post('kds/bump')
  @HttpCode(204)
  bump(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(bumpSchema)) body: BumpInput): Promise<void> {
    return this.dining.bump(user, id, body);
  }
}

/** The page behind the QR code on each table: anyone sitting there, no account needed. */
@Controller({ path: 'tables/:code', version: '1' })
export class TableQrController {
  constructor(private readonly dining: DiningService) {}

  @Public()
  @Get()
  menu(@Param('code', zod(tableCodeSchema)) code: string): Promise<TableMenu> {
    return this.dining.tableMenu(code);
  }
  @Public()
  @Post('order')
  order(@Param('code', zod(tableCodeSchema)) code: string, @Body(zod(guestOrderSchema)) body: GuestOrderInput): Promise<TableMenu> {
    return this.dining.guestOrder(code, body);
  }
  @Public()
  @Post('request')
  request(@Param('code', zod(tableCodeSchema)) code: string, @Body(zod(guestRequestSchema)) body: { kind: DiningRequest }): Promise<TableMenu> {
    return this.dining.guestRequest(code, body.kind);
  }
}
