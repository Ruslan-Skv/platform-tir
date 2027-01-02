import type { CrmImportKind } from './crm-import.columns';
import type { ImportIssue } from './crm-import-parse';

/** Типы ответов импорта из Excel: предпросмотр, применение, журнал. */
export type CrmImportRowStatus = 'ready' | 'existing' | 'duplicate' | 'error';

export type CrmImportPreviewRow = {
  /** Номер строки данных (1 — первая под заголовком). */
  number: number;
  status: CrmImportRowStatus;
  /** Прочитанные значения по ключам колонок (для таблицы предпросмотра). */
  values: Record<string, string | null>;
  issues: ImportIssue[];
  /** С чем свяжется строка. */
  match: {
    type: 'new' | 'existing' | 'duplicate' | 'none';
    label: string;
    /** Карточка клиента, к которой привяжется замер/договор. */
    customer?: { id: string; label: string; isNew: boolean };
  };
};

export type CrmImportPreview = {
  kind: CrmImportKind;
  fileName: string;
  sheetName: string;
  headers: string[];
  mapping: Array<{ header: string; key: string | null; label: string | null }>;
  unmapped: string[];
  summary: {
    total: number;
    ready: number;
    existing: number;
    duplicate: number;
    error: number;
    warnings: number;
    /** Будет создано карточек клиентов (для замеров/договоров). */
    newCustomers: number;
  };
  rows: CrmImportPreviewRow[];
  /** Строк в файле больше лимита — лишние не читаются. */
  truncated: boolean;
};

export type CrmImportApplyRowResult = {
  number: number;
  status: 'created' | 'updated' | 'skipped' | 'error';
  message: string;
  /** id созданной/обновлённой записи. */
  id?: string;
  /** id созданной карточки клиента (для замеров/договоров). */
  customerId?: string;
};

export type CrmImportApplyResult = {
  runId: string;
  kind: CrmImportKind;
  summary: { total: number; created: number; updated: number; skipped: number; failed: number };
  rows: CrmImportApplyRowResult[];
};

export type CrmImportApplyOptions = {
  /** Номера строк для импорта; пусто — все без ошибок. */
  rows?: number[];
  /** Клиенты: что делать с уже существующей карточкой. */
  existingCustomers?: 'update' | 'skip';
  /** Замеры/договоры: создавать карточку клиента, если телефон не найден. */
  createCustomers?: boolean;
  /** Замеры: менеджер, если в строке не указан или не найден; по умолчанию — импортирующий. */
  defaultManagerId?: string | null;
};
