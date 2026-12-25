import { Controller, Get, Param, Query } from '@nestjs/common';
import { type GuideArticle, type GuideIndex, type GuideRoute, hasPlatformPermission } from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { OptionalUser, Public } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { GuideService } from './guide.service';

const indexQuery = z.object({ city: z.string().trim().min(2).max(60) });
/** Whoever may publish content also previews drafts. */
const isStaff = (user: AuthUser | null) => !!user && hasPlatformPermission(user, 'content.publish');

@Public()
@Controller({ path: 'guide', version: '1' })
export class GuideController {
  constructor(private readonly guide: GuideService) {}

  @Get()
  index(@Query(zod(indexQuery)) q: z.infer<typeof indexQuery>, @OptionalUser() user: AuthUser | null): Promise<GuideIndex> {
    return this.guide.index(q.city, isStaff(user));
  }

  @Get('articles/:slug')
  article(@Param('slug') slug: string, @OptionalUser() user: AuthUser | null): Promise<GuideArticle> {
    return this.guide.article(slug, isStaff(user));
  }

  @Get('routes/:slug')
  route(@Param('slug') slug: string, @OptionalUser() user: AuthUser | null): Promise<GuideRoute> {
    return this.guide.route(slug, isStaff(user));
  }
}
