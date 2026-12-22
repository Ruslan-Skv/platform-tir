/** Часть загрузки — ниже client_max_body_size nginx (25m): файлы уходят на сервер без правок nginx. */
export const RESTORE_CHUNK_SIZE = 20 * 1024 * 1024;

export const MAX_RESTORE_FILE_BYTES = 4 * 1024 * 1024 * 1024;

/** Незавершённая загрузка удаляется через это время (закрыли вкладку, ушли). */
export const RESTORE_UPLOAD_TTL_MS = 2 * 60 * 60 * 1000;

/** Верхняя граница времени загрузки дампа во временную базу. */
export const RESTORE_TIMEOUT_MS = 2 * 60 * 60 * 1000;

/** Служебная база, через которую создаются, удаляются и переименовываются базы. */
export const MAINTENANCE_DATABASE = 'postgres';

export type RestoreFileFormat = 'plain' | 'gzip' | 'custom';

export const RESTORE_FILE_FORMAT_LABEL: Record<RestoreFileFormat, string> = {
  plain: 'SQL-дамп',
  gzip: 'SQL-дамп в архиве gzip',
  custom: 'Архив pg_dump (custom)',
};
