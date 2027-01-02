import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { normalizeContractNumberKey } from '../../contract-document-numbering/contract-document-number-unique';
import { CustomersService } from '../customers/customers.service';
import { MeasurementsCrudService } from '../measurements/measurements-crud.service';
import { ContractDocumentPackagesService } from '../contract-document-packages/contract-document-packages.service';
import {
  CRM_IMPORT_COLUMNS,
  CRM_IMPORT_EXAMPLE_ROWS,
  CRM_IMPORT_KIND_LABELS,
  CRM_IMPORT_KINDS,
  CRM_IMPORT_MAX_FILE_BYTES,
  CRM_IMPORT_MAX_ROWS,
  CRM_IMPORT_PREVIEW_ROWS,
  PACKAGE_STATUS_OPTIONS,
  type CrmImportKind,
} from './crm-import.columns';
import { readExcelTable, type ExcelCell } from './crm-import-excel';
import {
  cellToText,
  formatIsoDate,
  mapColumns,
  normalizeHeader,
  parseRow,
  phoneDigits,
} from './crm-import-parse';

/**
 * Импорт из Excel в CRM: клиенты, замеры, договоры. Два шага — предпросмотр (что прочитали,
 * с чем свяжем, что не так) и применение (только выбранные строки). Каждое применение
 * пишется в журнал `crm_import_runs`. Создание записей идёт через те же сервисы, что и
 * ручной ввод, — история, нумерация договоров и уведомления работают как обычно.
 */

export type {
  CrmImportApplyOptions,
  CrmImportApplyResult,
  CrmImportApplyRowResult,
  CrmImportPreview,
  CrmImportPreviewRow,
  CrmImportRowStatus,
} from './crm-import.types';
import type {
  CrmImportApplyOptions,
  CrmImportApplyResult,
  CrmImportApplyRowResult,
  CrmImportPreview,
  CrmImportPreviewRow,
  CrmImportRowStatus,
} from './crm-import.types';
import { CrmImportApplyService } from './crm-import-apply.service';
import { buildCrmImportTemplate } from './crm-import-template';
import {
  customerLabel,
  findCustomer,
  type CustomerLite,
  type Lookups,
  type ParsedFile,
  resolveDirection,
  resolveUser,
  type UserLite,
} from './crm-import-lookups';
@Injectable()
export class CrmImportService {
  private readonly logger = new Logger(CrmImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly measurements: MeasurementsCrudService,
    private readonly packages: ContractDocumentPackagesService,
    private readonly applier: CrmImportApplyService,
  ) {}

  /** Справочник видов импорта: колонки, примеры, допустимые значения, сотрудники и направления. */
  async meta() {
    const [users, directions] = await Promise.all([
      this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true, role: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      this.prisma.crmDirection.findMany({
        where: { isActive: true },
        select: { id: true, name: true, slug: true },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);
    return {
      kinds: CRM_IMPORT_KINDS.map((id) => ({
        id,
        label: CRM_IMPORT_KIND_LABELS[id],
        columns: CRM_IMPORT_COLUMNS[id].map(({ key, label, required, description }) => ({
          key,
          label,
          required,
          description,
        })),
        example: CRM_IMPORT_EXAMPLE_ROWS[id],
      })),
      options: {
        packageStatuses: PACKAGE_STATUS_OPTIONS.map(({ value, label }) => ({ value, label })),
      },
      directories: {
        managers: users.map((user) => ({
          id: user.id,
          name: [user.lastName, user.firstName].filter(Boolean).join(' '),
          email: user.email,
          role: user.role,
        })),
        directions,
      },
      limits: {
        maxFileBytes: CRM_IMPORT_MAX_FILE_BYTES,
        maxRows: CRM_IMPORT_MAX_ROWS,
        previewRows: CRM_IMPORT_PREVIEW_ROWS,
      },
    };
  }

  async preview(kind: CrmImportKind, file: { buffer: Buffer; originalname?: string }) {
    const parsedFile = this.parseFile(kind, file);
    const lookups = await this.loadLookups(parsedFile);
    const full = this.buildPreview(parsedFile, lookups);
    return { ...full, rows: full.rows.slice(0, CRM_IMPORT_PREVIEW_ROWS) };
  }

  async apply(
    kind: CrmImportKind,
    file: { buffer: Buffer; originalname?: string },
    options: CrmImportApplyOptions,
    actorUserId: string,
  ): Promise<CrmImportApplyResult> {
    const parsedFile = this.parseFile(kind, file);
    const lookups = await this.loadLookups(parsedFile);
    const preview = this.buildPreview(parsedFile, lookups);
    const selected = options.rows?.length ? new Set(options.rows) : null;
    const existingCustomers = options.existingCustomers ?? 'update';
    const createCustomers = options.createCustomers ?? true;

    const rows: CrmImportApplyRowResult[] = [];
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    for (const row of preview.rows) {
      if (selected && !selected.has(row.number)) continue;
      if (row.status === 'error') {
        rows.push({
          number: row.number,
          status: 'error',
          message: row.issues.find((i) => i.severity === 'error')?.text ?? 'Ошибка',
        });
        failed += 1;
        continue;
      }
      const source = parsedFile.parsed.find((p) => p.number === row.number)?.record;
      if (!source) {
        rows.push({ number: row.number, status: 'skipped', message: 'Пустая строка' });
        skipped += 1;
        continue;
      }
      try {
        const result = await this.applier.applyRow(source, row, lookups, {
          existingCustomers,
          createCustomers,
          actorUserId,
          defaultManagerId: options.defaultManagerId ?? null,
        });
        rows.push(result);
        if (result.status === 'created') created += 1;
        else if (result.status === 'updated') updated += 1;
        else if (result.status === 'skipped') skipped += 1;
        else failed += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Не удалось сохранить строку';
        this.logger.warn(`Импорт ${kind}, строка ${row.number}: ${message}`);
        rows.push({ number: row.number, status: 'error', message });
        failed += 1;
      }
    }

    const errors = rows
      .filter((r) => r.status === 'error')
      .map((r) => ({ row: r.number, message: r.message }));
    const run = await this.prisma.crmImportRun.create({
      data: {
        kind,
        fileName: parsedFile.fileName,
        total: rows.length,
        created,
        updated,
        skipped,
        failed,
        errors: errors.length > 0 ? (errors as unknown as object) : undefined,
        createdById: actorUserId,
      },
    });

    return {
      runId: run.id,
      kind,
      summary: { total: rows.length, created, updated, skipped, failed },
      rows,
    };
  }

  /** Журнал импортов — последние сверху. */
  async runs(limit = 20) {
    const rows = await this.prisma.crmImportRun.findMany({
      take: Math.min(Math.max(limit, 1), 100),
      orderBy: { createdAt: 'desc' },
      include: { createdBy: { select: { firstName: true, lastName: true, email: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      kindLabel: CRM_IMPORT_KIND_LABELS[row.kind as CrmImportKind] ?? row.kind,
      fileName: row.fileName,
      total: row.total,
      created: row.created,
      updated: row.updated,
      skipped: row.skipped,
      failed: row.failed,
      errors: Array.isArray(row.errors) ? row.errors : [],
      createdBy: row.createdBy
        ? [row.createdBy.lastName, row.createdBy.firstName].filter(Boolean).join(' ') ||
          row.createdBy.email
        : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** Шаблон xlsx: колонки, пример строки и лист «Справочники» с допустимыми значениями. */
  async buildTemplate(kind: CrmImportKind) {
    return buildCrmImportTemplate(kind, await this.meta());
  }
  // ---------- разбор файла ----------

  private parseFile(
    kind: CrmImportKind,
    file: { buffer: Buffer; originalname?: string },
  ): ParsedFile {
    if (file.buffer.length > CRM_IMPORT_MAX_FILE_BYTES) {
      throw new BadRequestException('Файл больше 10 МБ');
    }
    let table;
    try {
      table = readExcelTable(file.buffer);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Не удалось прочитать файл',
      );
    }
    const mapping = mapColumns(table.headers, kind);
    if (mapping.missingRequired.length > 0) {
      throw new BadRequestException(
        `В файле нет обязательных колонок: ${mapping.missingRequired.join(', ')}`,
      );
    }
    const rows = table.rows.slice(0, CRM_IMPORT_MAX_ROWS);
    const parsed = rows.map((cells, index) => {
      const line = parseRow(kind, cells, mapping);
      return { number: index + 1, cells, record: line.record, issues: line.issues };
    });
    const nonEmpty = parsed.filter((row) => row.record != null).length;
    if (nonEmpty === 0) {
      throw new BadRequestException('В файле нет данных (только заголовок или пустые строки)');
    }
    return {
      kind,
      fileName: file.originalname || 'файл',
      sheetName: table.sheetName,
      headers: table.headers,
      mapping,
      parsed,
      truncated: table.rows.length > CRM_IMPORT_MAX_ROWS,
    };
  }

  private async loadLookups(parsedFile: ParsedFile): Promise<Lookups> {
    const customers = await this.prisma.customer.findMany({
      where: { deletedAt: null, mergedIntoCustomerId: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        email: true,
        phone: true,
        phones: true,
        entityType: true,
        managerId: true,
        extendedProfile: true,
      },
    });
    const customersByPhone = new Map<string, CustomerLite>();
    const customersByEmail = new Map<string, CustomerLite>();
    for (const customer of customers) {
      const phones =
        customer.phones.length > 0 ? customer.phones : customer.phone ? [customer.phone] : [];
      for (const phone of phones) {
        const digits = phoneDigits(phone);
        if (digits.length >= 10 && !customersByPhone.has(digits))
          customersByPhone.set(digits, customer);
      }
      if (customer.email) {
        const email = customer.email.trim().toLowerCase();
        if (!customersByEmail.has(email)) customersByEmail.set(email, customer);
      }
    }

    const users = await this.prisma.user.findMany({
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    const byKey = new Map<string, UserLite>();
    const ambiguous = new Set<string>();
    const put = (key: string, user: UserLite) => {
      const existing = byKey.get(key);
      if (existing && existing.id !== user.id) ambiguous.add(key);
      else if (!existing) byKey.set(key, user);
    };
    for (const user of users) {
      const first = (user.firstName ?? '').trim();
      const last = (user.lastName ?? '').trim();
      put(user.email.trim().toLowerCase(), user);
      if (first && last) {
        put(normalizeHeader(`${last} ${first}`), user);
        put(normalizeHeader(`${first} ${last}`), user);
      } else if (first || last) {
        put(normalizeHeader(first || last), user);
      }
    }

    const directions = await this.prisma.crmDirection.findMany({
      where: { isActive: true },
      select: { id: true, name: true, slug: true },
    });

    // Существующие замеры: тот же телефон и дата заявки — дубль.
    const phonesInFile = new Set<string>();
    for (const row of parsedFile.parsed) {
      if (row.record?.kind === 'measurements' && row.record.record.phone) {
        phonesInFile.add(phoneDigits(row.record.record.phone));
      }
    }
    const measurementKeys = new Set<string>();
    if (phonesInFile.size > 0) {
      const measurements = await this.prisma.measurement.findMany({
        select: { customerPhone: true, receptionDate: true },
      });
      for (const measurement of measurements) {
        const digits = phoneDigits(measurement.customerPhone);
        if (phonesInFile.has(digits)) {
          measurementKeys.add(`${digits}|${measurement.receptionDate.toISOString().slice(0, 10)}`);
        }
      }
    }

    const numbersInFile = new Set<string>();
    for (const row of parsedFile.parsed) {
      if (row.record?.kind === 'contracts' && row.record.record.number) {
        const key = normalizeContractNumberKey(row.record.record.number);
        if (key) numbersInFile.add(key);
      }
    }
    const assignments =
      numbersInFile.size > 0
        ? await this.prisma.contractDocumentNumberAssignment.findMany({
            where: { numberKey: { in: [...numbersInFile] } },
            select: { numberKey: true },
          })
        : [];
    const assignedNumbers = new Set(assignments.map((a) => a.numberKey));

    return {
      customersByPhone,
      customersByEmail,
      users: { byKey, ambiguous },
      directions,
      measurementKeys,
      assignedNumbers,
    };
  }

  private buildPreview(parsedFile: ParsedFile, lookups: Lookups): CrmImportPreview {
    const seenKeys = new Map<string, number>();
    const rows: CrmImportPreviewRow[] = [];
    let ready = 0;
    let existing = 0;
    let duplicate = 0;
    let error = 0;
    let warnings = 0;
    let newCustomers = 0;

    for (const row of parsedFile.parsed) {
      if (!row.record) continue;
      const issues = [...row.issues];
      const values = this.rowValues(parsedFile, row.cells);
      let status: CrmImportRowStatus = issues.some((i) => i.severity === 'error')
        ? 'error'
        : 'ready';
      const match: CrmImportPreviewRow['match'] = { type: 'none', label: '' };

      if (row.record.kind === 'customers') {
        const record = row.record.record;
        const found = findCustomer(lookups, record.phones, record.email);
        if (found) {
          status = status === 'error' ? 'error' : 'existing';
          match.type = 'existing';
          match.label = `Совпадает с карточкой «${customerLabel(found)}»`;
        }
        const key =
          record.phones.map(phoneDigits).find((d) => d.length >= 10) ??
          record.email?.toLowerCase() ??
          null;
        if (key) {
          const first = seenKeys.get(key);
          if (first != null) {
            status = 'duplicate';
            match.type = 'duplicate';
            match.label = `Телефон/e-mail совпадает со строкой ${first}`;
          } else {
            seenKeys.set(key, row.number);
          }
        }
      }

      if (row.record.kind === 'measurements') {
        const record = row.record.record;
        this.annotateCustomer(match, lookups, record.phone ? [record.phone] : [], null, {
          createIfMissing: true,
          name: record.customerName,
        });
        const digits = phoneDigits(record.phone);
        const dateKey = record.receptionDate ? `${digits}|${record.receptionDate}` : null;
        if (dateKey && digits.length >= 10) {
          if (lookups.measurementKeys.has(dateKey)) {
            status = status === 'error' ? 'error' : 'existing';
            match.type = 'existing';
            match.label = `Замер этого клиента на ${formatIsoDate(record.receptionDate)} уже есть`;
          } else if (seenKeys.has(dateKey)) {
            status = 'duplicate';
            match.type = 'duplicate';
            match.label = `Повторяется со строкой ${seenKeys.get(dateKey)}`;
          } else {
            seenKeys.set(dateKey, row.number);
          }
        }
        if (record.direction && !resolveDirection(lookups, record.direction)) {
          issues.push({
            severity: 'warning',
            text: `Направление «${record.direction}» не найдено в справочнике, останется пустым`,
          });
        }
        for (const [field, label] of [
          ['manager', 'Менеджер'],
          ['surveyor', 'Замерщик'],
        ] as const) {
          const raw = record[field];
          if (!raw) continue;
          const resolved = resolveUser(lookups, raw);
          if (resolved === 'ambiguous')
            issues.push({
              severity: 'warning',
              text: `${label} «${raw}» — несколько сотрудников с таким именем, будет взят ответственный по умолчанию`,
            });
          else if (!resolved)
            issues.push({
              severity: 'warning',
              text: `${label} «${raw}» не найден, будет взят ответственный по умолчанию`,
            });
        }
      }

      if (row.record.kind === 'contracts') {
        const record = row.record.record;
        this.annotateCustomer(match, lookups, record.phone ? [record.phone] : [], record.email, {
          createIfMissing: true,
          name: record.customerName,
        });
        if (record.number) {
          const key = normalizeContractNumberKey(record.number);
          if (key && lookups.assignedNumbers.has(key)) {
            status = status === 'error' ? 'error' : 'existing';
            match.type = 'existing';
            match.label = `Договор № ${record.number} уже существует`;
          } else if (key && seenKeys.has(key)) {
            status = 'duplicate';
            match.type = 'duplicate';
            match.label = `Номер повторяется со строкой ${seenKeys.get(key)}`;
          } else if (key) {
            seenKeys.set(key, row.number);
          }
        }
        if (record.manager) {
          const resolved = resolveUser(lookups, record.manager);
          if (resolved === 'ambiguous')
            issues.push({
              severity: 'warning',
              text: `Менеджер «${record.manager}» — несколько сотрудников с таким именем, останется автором импорта`,
            });
          else if (!resolved)
            issues.push({
              severity: 'warning',
              text: `Менеджер «${record.manager}» не найден, ответственным станет автор импорта`,
            });
        }
      }

      if (status === 'ready') ready += 1;
      else if (status === 'existing') existing += 1;
      else if (status === 'duplicate') duplicate += 1;
      else error += 1;
      if (issues.some((i) => i.severity === 'warning')) warnings += 1;
      if (match.customer?.isNew) newCustomers += 1;
      rows.push({ number: row.number, status, values, issues, match });
    }

    return {
      kind: parsedFile.kind,
      fileName: parsedFile.fileName,
      sheetName: parsedFile.sheetName,
      headers: parsedFile.headers,
      mapping: parsedFile.headers.map((header, index) => ({
        header,
        key: parsedFile.mapping.keys[index] ?? null,
        label:
          CRM_IMPORT_COLUMNS[parsedFile.kind].find((c) => c.key === parsedFile.mapping.keys[index])
            ?.label ?? null,
      })),
      unmapped: parsedFile.mapping.unmapped,
      summary: { total: rows.length, ready, existing, duplicate, error, warnings, newCustomers },
      rows: rows.slice(0, CRM_IMPORT_PREVIEW_ROWS),
      truncated: parsedFile.truncated,
    };
  }

  /** Карточка клиента, к которой привяжется замер/договор: существующая по телефону/e-mail или новая. */
  private annotateCustomer(
    match: CrmImportPreviewRow['match'],
    lookups: Lookups,
    phones: string[],
    email: string | null,
    input: { createIfMissing: boolean; name: string },
  ) {
    const found = findCustomer(lookups, phones, email);
    if (found) {
      match.customer = { id: found.id, label: customerLabel(found), isNew: false };
      return;
    }
    if (input.createIfMissing) {
      match.customer = { id: '', label: input.name, isNew: true };
    }
  }

  private rowValues(parsedFile: ParsedFile, cells: ExcelCell[]): Record<string, string | null> {
    const values: Record<string, string | null> = {};
    parsedFile.mapping.keys.forEach((key, index) => {
      if (key) values[key] = cellToText(cells[index]);
    });
    return values;
  }
}
