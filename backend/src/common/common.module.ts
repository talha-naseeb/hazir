import { Global, Module } from '@nestjs/common';
import { AuditService } from './services/audit.service';
import { ErrorTrackingService } from './services/error-tracking.service';
import { StorageService } from './services/storage.service';

@Global()
@Module({
  providers: [AuditService, ErrorTrackingService, StorageService],
  exports: [AuditService, ErrorTrackingService, StorageService],
})
export class CommonModule {}
