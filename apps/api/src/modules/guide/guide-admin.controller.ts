import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { publishGuideSchema, type SaveGuideArticleInput, saveGuideArticleSchema, type SaveGuideRouteInput, saveGuideRouteSchema } from '@dari/contracts';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { GuideAdminService } from './guide-admin.service';

@RequirePermission('content.publish')
@Controller({ path: 'admin/guide', version: '1' })
export class GuideAdminController {
  constructor(private readonly guide: GuideAdminService) {}

  @Get('articles/:slug')
  article(@Param('slug') slug: string) {
    return this.guide.article(slug);
  }

  @Put('articles/:slug')
  save(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body(zod(saveGuideArticleSchema)) body: SaveGuideArticleInput) {
    return this.guide.saveArticle(user, slug, body);
  }

  @Post('articles/:slug/publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body(zod(publishGuideSchema)) body: { published: boolean }) {
    return this.guide.publishArticle(user, slug, body.published);
  }

  @Put('routes/:slug')
  saveRoute(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body(zod(saveGuideRouteSchema)) body: SaveGuideRouteInput) {
    return this.guide.saveRoute(user, slug, body);
  }

  @Post('routes/:slug/publish')
  @HttpCode(200)
  publishRoute(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body(zod(publishGuideSchema)) body: { published: boolean }) {
    return this.guide.publishRoute(user, slug, body.published);
  }
}
