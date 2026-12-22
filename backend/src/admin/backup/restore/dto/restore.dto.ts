import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_RESTORE_FILE_BYTES } from '../restore.constants';

/** POST admin/backup/restore/upload — начать загрузку файла дампа. */
export class StartRestoreUploadDto {
  @IsString()
  @MaxLength(255)
  fileName!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_RESTORE_FILE_BYTES, {
    message: 'Файл больше 4 ГБ — восстановите его скриптом на сервере',
  })
  sizeBytes!: number;
}

/** POST admin/backup/restore — восстановить базу из загруженного файла. */
export class RestoreDatabaseDto {
  @IsString()
  @MaxLength(64)
  uploadId!: string;
}
