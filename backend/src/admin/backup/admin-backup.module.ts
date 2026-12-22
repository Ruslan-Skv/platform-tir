import { Module } from '@nestjs/common';
import { AdminBackupController } from './admin-backup.controller';
import { AdminBackupService } from './admin-backup.service';
import { AdminRestoreController } from './admin-restore.controller';
import { BackupOperationLock } from './backup-operation.lock';
import { DatabaseRestoreService } from './database-restore.service';
import { RestoreUploadsService } from './restore/restore-uploads.service';

@Module({
  controllers: [AdminBackupController, AdminRestoreController],
  providers: [
    AdminBackupService,
    BackupOperationLock,
    RestoreUploadsService,
    DatabaseRestoreService,
  ],
})
export class AdminBackupModule {}
