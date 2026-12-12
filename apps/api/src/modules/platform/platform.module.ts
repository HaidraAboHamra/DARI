import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { OutboxService } from './outbox.service';
import { SettingsService } from './settings.service';

@Global()
@Module({ providers: [OutboxService, AuditService, SettingsService], exports: [OutboxService, AuditService, SettingsService] })
export class PlatformModule {}
