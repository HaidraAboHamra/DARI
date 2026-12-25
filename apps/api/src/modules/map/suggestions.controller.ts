import { Body, Controller, Get, Post } from '@nestjs/common';
import { type CreateSuggestionInput, createSuggestionSchema, type MySuggestion } from '@dari/contracts';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { SuggestionsService } from './suggestions.service';

/** «أضف مكاناً» and «صحّح معلومة»: signed-in visitors only. */
@Controller({ path: 'map/suggestions', version: '1' })
export class SuggestionsController {
  constructor(private readonly suggestions: SuggestionsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body(zod(createSuggestionSchema)) body: CreateSuggestionInput): Promise<MySuggestion> {
    return this.suggestions.create(user, body);
  }

  @Get('mine')
  mine(@CurrentUser() user: AuthUser): Promise<MySuggestion[]> {
    return this.suggestions.mine(user.id);
  }
}
