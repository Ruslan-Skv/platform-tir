import * as XLSX from 'xlsx';

import { CrmImportService } from './crm-import.service';
import { CrmImportApplyService } from './crm-import-apply.service';
import type { ExcelCell } from './crm-import-excel';

function xlsxBuffer(rows: ExcelCell[][]): Buffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Лист 1');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

const ivanov = {
  id: 'cust-1',
  firstName: 'Иван',
  lastName: 'Иванов',
  company: null,
  email: null,
  phone: '+7 900 123-45-67',
  phones: ['+7 900 123-45-67'],
  entityType: 'PERSON',
  managerId: null,
  extendedProfile: { lastName: 'Иванов', firstName: 'Иван', patronymic: 'Иванович' },
};

const users = [
  { id: 'user-1', firstName: 'Пётр', lastName: 'Петров', email: 'petrov@example.ru' },
  { id: 'user-2', firstName: 'Анна', lastName: null, email: 'anna@example.ru' },
];

function makeService(overrides: Record<string, Record<string, unknown>> = {}) {
  const prisma = {
    customer: { findMany: jest.fn().mockResolvedValue([ivanov]) },
    user: { findMany: jest.fn().mockResolvedValue(users) },
    crmDirection: {
      findMany: jest.fn().mockResolvedValue([{ id: 'dir-1', name: 'Ремонт', slug: 'repair' }]),
    },
    measurement: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentNumberAssignment: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentObject: { create: jest.fn().mockResolvedValue({ id: 'obj-1' }) },
    contractDocumentPackage: { update: jest.fn().mockResolvedValue({}) },
    crmImportRun: {
      create: jest.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => ({
        id: 'run-1',
        ...args.data,
      })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    ...overrides.prisma,
  };
  const customers = {
    create: jest.fn().mockImplementation(async (dto: Record<string, unknown>) => ({
      id: 'cust-new',
      firstName: dto.firstName,
      lastName: dto.lastName ?? null,
      company: null,
      email: dto.email ?? null,
      phone: (dto.phones as string[] | undefined)?.[0] ?? null,
      phones: dto.phones ?? [],
      managerId: dto.managerId ?? null,
    })),
    update: jest.fn().mockResolvedValue({ id: 'cust-1' }),
    ...overrides.customers,
  };
  const measurements = {
    create: jest.fn().mockResolvedValue({ id: 'meas-1' }),
    ...overrides.measurements,
  };
  const packages = { create: jest.fn().mockResolvedValue({ id: 'pkg-1' }), ...overrides.packages };
  const service = new CrmImportService(
    prisma as never,
    customers as never,
    measurements as never,
    packages as never,
    new CrmImportApplyService(
      prisma as never,
      customers as never,
      measurements as never,
      packages as never,
    ),
  );
  return { service, prisma, customers, measurements, packages };
}

describe('crm-import: клиенты', () => {
  const file = xlsxBuffer([
    ['Название', 'Телефон', 'Email', 'Компания', 'Источник', 'Статус', 'Менеджер', 'Комментарий'],
    ['Иванов Иван Иванович', '+7 900 123-45-67', null, null, null, null, null, null],
    [
      'Петров Пётр Петрович',
      '89007654321',
      'petrov@example.ru',
      null,
      'Рекомендация',
      'Клиент',
      'Петров Пётр',
      null,
    ],
    ['Петров Пётр', '+7 (900) 765-43-21', null, null, null, null, null, null],
    ['Сидоров', 'звоните', null, null, null, 'VIP', null, null],
    ['Иванов Иван Иванович', '89001234567', 'ivan@new.ru', null, null, null, null, null],
  ]);

  it('предпросмотр: существующий, новый, дубли в файле, ошибка', async () => {
    const { service } = makeService();
    const preview = await service.preview('customers', {
      buffer: file,
      originalname: 'клиенты.xlsx',
    });

    expect(preview.fileName).toBe('клиенты.xlsx');
    expect(preview.mapping.map((m) => m.key)).toEqual([
      'name',
      'phones',
      'email',
      'company',
      'source',
      'status',
      'manager',
      'notes',
    ]);
    expect(preview.summary).toEqual({
      total: 5,
      ready: 1,
      existing: 1,
      duplicate: 2,
      error: 1,
      warnings: 0,
      newCustomers: 0,
    });
    expect(preview.rows[0]).toMatchObject({
      number: 1,
      status: 'existing',
      match: { type: 'existing', label: 'Совпадает с карточкой «Иванов Иван Иванович»' },
    });
    expect(preview.rows[1]).toMatchObject({ number: 2, status: 'ready', match: { type: 'none' } });
    expect(preview.rows[2]).toMatchObject({
      number: 3,
      status: 'duplicate',
      match: { type: 'duplicate', label: 'Телефон/e-mail совпадает со строкой 2' },
    });
    expect(preview.rows[4]).toMatchObject({ number: 5, status: 'duplicate' });
    expect(preview.rows[3]).toMatchObject({ number: 4, status: 'error' });
    expect(preview.rows[3]?.issues.map((i) => i.text)).toEqual([
      'Телефон не распознан: «звоните»',
      'Статус «VIP» не распознан, допустимо: Лид / Перспектива / Клиент / Неактивен / Потерян',
    ]);
  });

  it('применение: новый создаётся, существующий дополняется e-mail, повторы и ошибки не проходят', async () => {
    const { service, customers, prisma } = makeService();
    const result = await service.apply('customers', { buffer: file }, {}, 'user-1');

    expect(result.summary).toEqual({ total: 5, created: 1, updated: 1, skipped: 2, failed: 1 });
    expect(result.rows.map((r) => [r.number, r.status])).toEqual([
      [1, 'skipped'],
      [2, 'created'],
      [3, 'skipped'],
      [4, 'error'],
      [5, 'updated'],
    ]);
    expect(customers.create).toHaveBeenCalledTimes(1);
    expect(customers.create.mock.calls[0]?.[0]).toMatchObject({
      firstName: 'Пётр',
      lastName: 'Петров',
      phones: ['+7 900 765-43-21'],
      email: 'petrov@example.ru',
      entityType: 'PERSON',
      source: 'REFERRAL',
      status: 'CUSTOMER',
      managerId: 'user-1',
      extendedProfile: {
        type: 'PERSON',
        lastName: 'Петров',
        firstName: 'Пётр',
        patronymic: 'Петрович',
        fullName: 'Петров Пётр Петрович',
      },
    });
    expect(customers.create.mock.calls[0]?.[1]).toBe('user-1');
    // Строка 1 дополнить нечем; строка 3 после создания Петрова — тоже; строка 5 приносит e-mail.
    expect(customers.update).toHaveBeenCalledTimes(1);
    expect(customers.update.mock.calls[0]?.[0]).toBe('cust-1');
    expect(customers.update.mock.calls[0]?.[1]).toEqual({ email: 'ivan@new.ru' });
    expect(prisma.crmImportRun.create).toHaveBeenCalledTimes(1);
    expect(prisma.crmImportRun.create.mock.calls[0]?.[0].data).toMatchObject({
      kind: 'customers',
      total: 5,
      created: 1,
      updated: 1,
      skipped: 2,
      failed: 1,
      createdById: 'user-1',
    });
  });

  it('применение с политикой skip не трогает существующих', async () => {
    const { service, customers } = makeService();
    const result = await service.apply(
      'customers',
      { buffer: file },
      { existingCustomers: 'skip' },
      'user-1',
    );
    expect(customers.update).not.toHaveBeenCalled();
    expect(result.rows[0]).toMatchObject({
      number: 1,
      status: 'skipped',
      message: 'Карточка уже существует',
    });
    expect(result.summary).toEqual({ total: 5, created: 1, updated: 0, skipped: 3, failed: 1 });
  });

  it('применение только выбранных строк', async () => {
    const { service, customers } = makeService();
    const result = await service.apply('customers', { buffer: file }, { rows: [5] }, 'user-1');
    expect(result.summary.total).toBe(1);
    expect(customers.create).not.toHaveBeenCalled();
    expect(customers.update).toHaveBeenCalledTimes(1);
  });
});

describe('crm-import: замеры', () => {
  const file = xlsxBuffer([
    [
      'Клиент',
      'Телефон',
      'Дата заявки',
      'Дата замера',
      'Адрес',
      'Направление',
      'Менеджер',
      'Статус',
      'Комментарий',
    ],
    [
      'Иванов Иван Иванович',
      '+7 900 123-45-67',
      '15.01.2026',
      '17.01.2026',
      'ул. Полярные Зори, 10',
      'Ремонт',
      'Петров Пётр',
      'Выполнен',
      null,
    ],
    [
      'Новикова Анна',
      '89001112233',
      new Date(2026, 0, 20),
      null,
      'ул. Ленина, 5',
      null,
      'Неизвестный',
      null,
      null,
    ],
    [
      'Иванов Иван Иванович',
      '+7 900 123-45-67',
      '2026-01-15',
      null,
      null,
      null,
      null,
      null,
      'повтор',
    ],
  ]);

  it('предпросмотр: связь с клиентом, дубль замера, предупреждения по сотрудникам', async () => {
    const { service, prisma } = makeService({
      prisma: {
        measurement: {
          findMany: jest.fn().mockResolvedValue([
            {
              customerPhone: '+7 900 123-45-67',
              receptionDate: new Date('2026-01-15T00:00:00.000Z'),
            },
          ]),
        },
      },
    });
    const preview = await service.preview('measurements', { buffer: file });

    expect(preview.summary).toMatchObject({
      total: 3,
      ready: 1,
      existing: 2,
      duplicate: 0,
      error: 0,
      warnings: 1,
      newCustomers: 1,
    });
    expect(preview.rows[0]).toMatchObject({
      status: 'existing',
      match: {
        customer: { id: 'cust-1', isNew: false },
        label: 'Замер этого клиента на 15.01.2026 уже есть',
      },
    });
    expect(preview.rows[1]).toMatchObject({
      status: 'ready',
      match: { customer: { isNew: true, label: 'Новикова Анна' } },
    });
    expect(preview.rows[1]?.issues.map((i) => i.text)).toEqual([
      'Менеджер «Неизвестный» не найден, будет взят ответственный по умолчанию',
    ]);
    expect(prisma.measurement.findMany).toHaveBeenCalled();
  });

  it('применение: клиент создаётся, замер — с менеджером по умолчанию и направлением', async () => {
    const { service, customers, measurements, prisma } = makeService();
    const result = await service.apply('measurements', { buffer: file }, { rows: [2] }, 'user-1');

    expect(result.summary).toEqual({ total: 1, created: 1, updated: 0, skipped: 0, failed: 0 });
    expect(customers.create).toHaveBeenCalledTimes(1);
    expect(customers.create.mock.calls[0]?.[0]).toMatchObject({
      firstName: 'Анна',
      lastName: 'Новикова',
      phones: ['+7 900 111-22-33'],
      notes: 'Карточка создана при импорте из Excel',
    });
    expect(measurements.create).toHaveBeenCalledTimes(1);
    expect(measurements.create.mock.calls[0]?.[0]).toMatchObject({
      managerId: 'user-1',
      receptionDate: '2026-01-20',
      surveyorId: undefined,
      directionId: undefined,
      customerName: 'Новикова Анна',
      customerPhone: '+7 900 111-22-33',
      customerId: 'cust-new',
      status: 'NEW',
    });
    expect(prisma.crmImportRun.create).toHaveBeenCalled();
  });

  it('применение: известный менеджер и замерщик, существующий клиент', async () => {
    const { service, measurements } = makeService({
      prisma: {
        customer: { findMany: jest.fn().mockResolvedValue([ivanov]) },
      },
    });
    // Отключаем создание дубля: убираем существующий замер (по умолчанию их нет).
    await service.apply('measurements', { buffer: file }, { rows: [1] }, 'user-1');
    expect(measurements.create.mock.calls[0]?.[0]).toMatchObject({
      managerId: 'user-1',
      customerId: 'cust-1',
      directionId: 'dir-1',
      status: 'COMPLETED',
      executionDate: '2026-01-17',
    });
  });
});

describe('crm-import: договоры', () => {
  const file = xlsxBuffer([
    [
      'Номер договора',
      'Дата договора',
      'Направление',
      'Заказчик',
      'Телефон',
      'Email',
      'Адрес объекта',
      'Сумма',
      'Статус',
      'Менеджер',
      'Комментарий',
    ],
    [
      'Р-2026/015',
      '20.01.2026',
      'Ремонт',
      'Иванов Иван Иванович',
      '+7 900 123-45-67',
      null,
      'ул. Полярные Зори, 10',
      '350 000',
      'Подписан',
      'Петров Пётр',
      'срочно',
    ],
    [
      'Р-2026/015',
      '20.01.2026',
      'Ремонт',
      'Иванов Иван Иванович',
      '+7 900 123-45-67',
      null,
      'ул. Полярные Зори, 10',
      '350 000',
      'Подписан',
      null,
      null,
    ],
    [null, null, 'Окна', 'ООО «Ромашка»', '89005556677', null, null, '125000,50', null, null, null],
  ]);

  it('предпросмотр: существующий номер, дубль номера в файле, новый без номера', async () => {
    const { service, prisma } = makeService({
      prisma: {
        contractDocumentNumberAssignment: {
          findMany: jest.fn().mockResolvedValue([{ numberKey: 'Р-2026/015' }]),
        },
      },
    });
    const preview = await service.preview('contracts', { buffer: file });
    expect(prisma.contractDocumentNumberAssignment.findMany).toHaveBeenCalled();
    expect(preview.summary).toEqual({
      total: 3,
      ready: 1,
      existing: 2,
      duplicate: 0,
      error: 0,
      warnings: 0,
      newCustomers: 1,
    });
    expect(preview.rows[0]).toMatchObject({
      status: 'existing',
      match: { label: 'Договор № Р-2026/015 уже существует' },
    });
    expect(preview.rows[1]).toMatchObject({
      status: 'existing',
      match: { label: 'Договор № Р-2026/015 уже существует' },
    });
    expect(preview.rows[2]).toMatchObject({
      status: 'ready',
      match: { customer: { isNew: true } },
    });
  });

  it('применение: объект, пакет с блоком заказчика, статус и дата подписания; повтор номера пропускается', async () => {
    const { service, packages, prisma, customers } = makeService();
    const result = await service.apply('contracts', { buffer: file }, { rows: [1, 2] }, 'user-1');

    expect(result.summary).toEqual({ total: 2, created: 1, updated: 0, skipped: 1, failed: 0 });
    expect(result.rows[1]).toMatchObject({
      number: 2,
      status: 'skipped',
      message: 'Номер договора повторяется в файле',
    });
    expect(prisma.contractDocumentObject.create).toHaveBeenCalledTimes(1);
    expect(prisma.contractDocumentObject.create).toHaveBeenCalledWith({
      data: {
        name: 'ул. Полярные Зори, 10',
        customerName: 'Иванов Иван Иванович',
        address: 'ул. Полярные Зори, 10',
        notes: 'срочно',
      },
    });
    expect(packages.create).toHaveBeenCalledTimes(1);
    const [dto, actorId] = packages.create.mock.calls[0] as unknown as [
      Record<string, unknown>,
      string,
    ];
    expect(actorId).toBe('user-1');
    expect(dto).toMatchObject({ kind: 'REPAIR', responsibleManagerId: 'user-1' });
    const formData = dto.formData as Record<string, Record<string, unknown>>;
    expect(formData.contract).toEqual({
      number: 'Р-2026/015',
      date: '20.01.2026',
      totalAmount: '350000',
      discountPercent: '',
      discountType: 'PERCENT',
    });
    expect(formData.customer).toMatchObject({
      type: 'PERSON',
      fullName: 'Иванов Иван Иванович',
      phone: '+7 900 123-45-67',
    });
    expect(prisma.contractDocumentPackage.update).toHaveBeenCalledWith({
      where: { id: 'pkg-1' },
      data: expect.objectContaining({
        documentObjectId: 'obj-1',
        status: 'CONTRACT_CONCLUDED',
        formData: expect.objectContaining({ contractConcludedAt: '2026-01-20T00:00:00.000Z' }),
      }),
    });
    expect(customers.create).not.toHaveBeenCalled();
  });

  it('применение: новый клиент создаётся, договор без статуса остаётся «в проекте»', async () => {
    const { service, packages, prisma, customers } = makeService();
    await service.apply('contracts', { buffer: file }, { rows: [3] }, 'user-1');
    expect(customers.create).toHaveBeenCalledTimes(1);
    const [dto] = packages.create.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(dto).toMatchObject({ kind: 'WINDOWS' });
    expect((dto.formData as { customer: { type: string } }).customer.type).toBe('PERSON');
    expect(prisma.contractDocumentPackage.update).toHaveBeenCalledWith({
      where: { id: 'pkg-1' },
      data: { documentObjectId: 'obj-1' },
    });
  });
});

describe('crm-import: шаблон и журнал', () => {
  it('шаблон: лист с колонками и примером + справочники', async () => {
    const { service } = makeService();
    const buffer = await service.buildTemplate('measurements');
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    expect(workbook.SheetNames).toEqual(['Замеры', 'Справочники']);
    const rows = XLSX.utils.sheet_to_json<ExcelCell[]>(workbook.Sheets['Замеры']!, { header: 1 });
    expect(rows[0]).toEqual([
      'Клиент',
      'Телефон',
      'Дата заявки',
      'Дата замера',
      'Адрес',
      'Направление',
      'Менеджер',
      'Замерщик',
      'Статус',
      'Желаемое время',
      'Комментарий',
    ]);
    expect(rows[1]?.[0]).toBe('Иванов Иван Иванович');
    const dictionary = XLSX.utils.sheet_to_json<ExcelCell[]>(workbook.Sheets['Справочники']!, {
      header: 1,
      defval: '',
    });
    expect(
      dictionary.some((row) => row[0] === 'Статус' && String(row[1]).includes('Выполнен')),
    ).toBe(true);
    expect(
      dictionary.some(
        (row) => row[0] === 'Менеджер / Замерщик' && String(row[1]).includes('Петров Пётр'),
      ),
    ).toBe(true);
  });

  it('журнал: последние сверху с автором', async () => {
    const { service } = makeService({
      prisma: {
        crmImportRun: {
          create: jest.fn().mockResolvedValue({ id: 'run-1' }),
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'run-1',
              kind: 'customers',
              fileName: 'a.xlsx',
              total: 3,
              created: 2,
              updated: 1,
              skipped: 0,
              failed: 0,
              errors: [{ row: 2, message: 'x' }],
              createdBy: { firstName: 'Пётр', lastName: 'Петров', email: 'p@example.ru' },
              createdAt: new Date('2026-01-20T10:00:00.000Z'),
            },
          ]),
        },
      },
    });
    const runs = await service.runs();
    expect(runs[0]).toMatchObject({
      id: 'run-1',
      kindLabel: 'Клиенты',
      createdBy: 'Петров Пётр',
      errors: [{ row: 2, message: 'x' }],
    });
  });

  it('обязательных колонок нет — понятная ошибка', async () => {
    const { service } = makeService();
    await expect(
      service.preview('customers', {
        buffer: xlsxBuffer([
          ['Что-то', 'Другое'],
          ['1', '2'],
        ]),
      }),
    ).rejects.toThrow('В файле нет обязательных колонок: Название');
  });
});
