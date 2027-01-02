import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

/** Виды импорта: клиенты, замеры, договоры. */
export const CRM_IMPORT_KINDS = ['customers', 'measurements', 'contracts'] as const;

export type CrmImportKind = (typeof CRM_IMPORT_KINDS)[number];

export const CRM_IMPORT_KIND_LABELS: Record<CrmImportKind, string> = {
  customers: 'Клиенты',
  measurements: 'Замеры',
  contracts: 'Договоры',
};

/** Лимиты одного файла. */
export const CRM_IMPORT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const CRM_IMPORT_MAX_ROWS = 2000;
/** В предпросмотре возвращается не больше строк (остальные видны в сводке). */
export const CRM_IMPORT_PREVIEW_ROWS = 500;

export type CrmImportColumnDef = {
  /** Ключ поля в записи импорта. */
  key: string;
  /** Заголовок в шаблоне. */
  label: string;
  /** Допустимые заголовки в файле (в нижнем регистре, без «ё»). */
  aliases: string[];
  required: boolean;
  description: string;
};

export const CRM_IMPORT_COLUMNS: Record<CrmImportKind, CrmImportColumnDef[]> = {
  customers: [
    {
      key: 'name',
      label: 'Название',
      aliases: [
        'название',
        'фио',
        'наименование',
        'заказчик',
        'клиент',
        'имя',
        'name',
        'customer',
        'client',
      ],
      required: true,
      description: 'ФИО или название компании',
    },
    {
      key: 'phones',
      label: 'Телефон',
      aliases: ['телефон', 'телефоны', 'тел', 'phone', 'phones', 'tel'],
      required: false,
      description: 'Один или несколько через запятую/точку с запятой',
    },
    {
      key: 'email',
      label: 'Email',
      aliases: ['email', 'e-mail', 'почта', 'имейл', 'email адрес'],
      required: false,
      description: 'Адрес электронной почты',
    },
    {
      key: 'company',
      label: 'Компания',
      aliases: ['компания', 'организация', 'название компании', 'company'],
      required: false,
      description: 'Для ИП/ООО',
    },
    {
      key: 'address',
      label: 'Адрес',
      aliases: ['адрес', 'адрес проживания', 'address'],
      required: false,
      description: 'Адрес проживания / регистрации',
    },
    {
      key: 'objectAddress',
      label: 'Адрес объекта',
      aliases: ['адрес объекта', 'объект', 'object address'],
      required: false,
      description: 'Адрес объекта работ',
    },
    {
      key: 'source',
      label: 'Источник',
      aliases: ['источник', 'источник заявки', 'откуда', 'source'],
      required: false,
      description: 'Сайт / Телефон / Рекомендация / …',
    },
    {
      key: 'status',
      label: 'Статус',
      aliases: ['статус', 'статус клиента', 'status'],
      required: false,
      description: 'Лид / Перспектива / Клиент / …',
    },
    {
      key: 'stage',
      label: 'Этап сделки',
      aliases: ['этап', 'этап сделки', 'stage'],
      required: false,
      description: 'Новая / Контакт / … / Выиграна',
    },
    {
      key: 'dealValue',
      label: 'Сумма сделки',
      aliases: ['сумма', 'сумма сделки', 'стоимость', 'deal value', 'сумма договора'],
      required: false,
      description: 'Рубли',
    },
    {
      key: 'manager',
      label: 'Менеджер',
      aliases: ['менеджер', 'ответственный', 'менеджер клиента', 'manager'],
      required: false,
      description: 'ФИО или e-mail сотрудника',
    },
    { key: 'inn', label: 'ИНН', aliases: ['инн', 'inn'], required: false, description: '' },
    { key: 'ogrn', label: 'ОГРН', aliases: ['огрн', 'ogrn'], required: false, description: '' },
    {
      key: 'notes',
      label: 'Комментарий',
      aliases: ['комментарий', 'примечание', 'заметки', 'notes', 'comment'],
      required: false,
      description: '',
    },
  ],
  measurements: [
    {
      key: 'customerName',
      label: 'Клиент',
      aliases: ['клиент', 'фио', 'заказчик', 'имя', 'customer'],
      required: true,
      description: 'ФИО клиента',
    },
    {
      key: 'phone',
      label: 'Телефон',
      aliases: ['телефон', 'тел', 'phone', 'tel'],
      required: true,
      description: 'По нему связывается с карточкой клиента',
    },
    {
      key: 'receptionDate',
      label: 'Дата заявки',
      aliases: ['дата заявки', 'дата обращения', 'дата', 'reception date'],
      required: true,
      description: 'Дата поступления заявки',
    },
    {
      key: 'executionDate',
      label: 'Дата замера',
      aliases: ['дата замера', 'дата проведения', 'execution date'],
      required: false,
      description: '',
    },
    {
      key: 'address',
      label: 'Адрес',
      aliases: ['адрес', 'адрес объекта', 'address'],
      required: false,
      description: 'Адрес объекта замера',
    },
    {
      key: 'direction',
      label: 'Направление',
      aliases: ['направление', 'услуга', 'direction'],
      required: false,
      description: 'Название из справочника направлений',
    },
    {
      key: 'manager',
      label: 'Менеджер',
      aliases: ['менеджер', 'ответственный', 'manager'],
      required: false,
      description: 'ФИО или e-mail сотрудника',
    },
    {
      key: 'surveyor',
      label: 'Замерщик',
      aliases: ['замерщик', 'surveyor'],
      required: false,
      description: 'ФИО или e-mail сотрудника',
    },
    {
      key: 'status',
      label: 'Статус',
      aliases: ['статус', 'status'],
      required: false,
      description: 'Новая / Назначен / В работе / Выполнен / …',
    },
    {
      key: 'preferredTime',
      label: 'Желаемое время',
      aliases: ['желаемое время', 'время', 'preferred time'],
      required: false,
      description: 'Свободный текст',
    },
    {
      key: 'comments',
      label: 'Комментарий',
      aliases: ['комментарий', 'примечание', 'comments', 'comment'],
      required: false,
      description: '',
    },
  ],
  contracts: [
    {
      key: 'number',
      label: 'Номер договора',
      aliases: ['номер', 'номер договора', 'договор', 'number'],
      required: false,
      description: 'Как в учётной системе; пусто — номер присвоится позже',
    },
    {
      key: 'date',
      label: 'Дата договора',
      aliases: ['дата', 'дата договора', 'date'],
      required: false,
      description: '',
    },
    {
      key: 'kind',
      label: 'Направление',
      aliases: ['направление', 'вид договора', 'тип', 'kind'],
      required: true,
      description: 'Ремонт / Окна / Двери / Жалюзи / Потолки / Мебель',
    },
    {
      key: 'customerName',
      label: 'Заказчик',
      aliases: ['заказчик', 'клиент', 'фио', 'customer'],
      required: true,
      description: 'ФИО или название компании',
    },
    {
      key: 'phone',
      label: 'Телефон',
      aliases: ['телефон', 'тел', 'phone', 'tel'],
      required: false,
      description: 'По нему связывается с карточкой клиента',
    },
    {
      key: 'email',
      label: 'Email',
      aliases: ['email', 'e-mail', 'почта'],
      required: false,
      description: '',
    },
    {
      key: 'address',
      label: 'Адрес объекта',
      aliases: ['адрес объекта', 'адрес', 'объект', 'address'],
      required: false,
      description: '',
    },
    {
      key: 'amount',
      label: 'Сумма',
      aliases: ['сумма', 'сумма договора', 'стоимость', 'amount', 'total'],
      required: true,
      description: 'Рубли',
    },
    {
      key: 'status',
      label: 'Статус',
      aliases: ['статус', 'status'],
      required: false,
      description: 'В проекте / Подписан / Отказ (по умолчанию — в проекте)',
    },
    {
      key: 'manager',
      label: 'Менеджер',
      aliases: ['менеджер', 'ответственный', 'manager'],
      required: false,
      description: 'ФИО или e-mail сотрудника',
    },
    {
      key: 'comments',
      label: 'Комментарий',
      aliases: ['комментарий', 'примечание', 'comments', 'comment'],
      required: false,
      description: 'Заметка к объекту',
    },
  ],
};

/** Справочники с русскими подписями: строка файла → значение enum (принимается и сам код). */
export type EnumOption<Value extends string> = { value: Value; label: string; aliases?: string[] };

export const CUSTOMER_SOURCE_OPTIONS: EnumOption<string>[] = [
  { value: 'WEBSITE', label: 'Сайт', aliases: ['интернет', 'сайт'] },
  { value: 'PHONE', label: 'Телефон', aliases: ['звонок', 'по телефону'] },
  { value: 'EMAIL', label: 'Email', aliases: ['почта', 'e-mail'] },
  { value: 'REFERRAL', label: 'Рекомендация', aliases: ['по рекомендации', 'рекомендации'] },
  {
    value: 'SOCIAL',
    label: 'Соцсети',
    aliases: ['соц сети', 'соцсеть', 'вк', 'instagram', 'инстаграм'],
  },
  { value: 'ADVERTISING', label: 'Реклама', aliases: ['реклама'] },
  { value: 'EXHIBITION', label: 'Выставка', aliases: ['выставка'] },
  { value: 'OTHER', label: 'Другое', aliases: ['другое', 'иное'] },
];

export const CUSTOMER_STATUS_OPTIONS: EnumOption<string>[] = [
  { value: 'LEAD', label: 'Лид', aliases: ['лид', 'новый'] },
  { value: 'PROSPECT', label: 'Перспектива', aliases: ['перспектива', 'переговоры'] },
  { value: 'CUSTOMER', label: 'Клиент', aliases: ['клиент', 'заказчик'] },
  { value: 'INACTIVE', label: 'Неактивен', aliases: ['неактивен', 'не активен'] },
  { value: 'CHURNED', label: 'Потерян', aliases: ['потерян', 'отказ'] },
];

export const DEAL_STAGE_OPTIONS: EnumOption<string>[] = [
  { value: 'NEW', label: 'Новая', aliases: ['новая'] },
  { value: 'CONTACTED', label: 'Контакт', aliases: ['контакт', 'связались'] },
  { value: 'QUALIFIED', label: 'Квалифицирована', aliases: ['квалифицирована'] },
  { value: 'PROPOSAL', label: 'Предложение', aliases: ['предложение', 'смета'] },
  { value: 'NEGOTIATION', label: 'Переговоры', aliases: ['переговоры'] },
  { value: 'WON', label: 'Выиграна', aliases: ['выиграна', 'успех'] },
  { value: 'LOST', label: 'Проиграна', aliases: ['проиграна', 'отказ'] },
];

export const MEASUREMENT_STATUS_OPTIONS: EnumOption<string>[] = [
  { value: 'NEW', label: 'Новая', aliases: ['новая'] },
  { value: 'ASSIGNED', label: 'Назначен', aliases: ['назначен'] },
  { value: 'IN_PROGRESS', label: 'В работе', aliases: ['в работе'] },
  { value: 'COMPLETED', label: 'Выполнен', aliases: ['выполнен', 'завершён'] },
  { value: 'CANCELLED', label: 'Отменён', aliases: ['отменён', 'отменен'] },
  { value: 'CONVERTED', label: 'Конвертирован', aliases: ['конвертирован', 'в договор'] },
];

export const PACKAGE_KIND_OPTIONS: EnumOption<ContractDocumentPackageKind>[] = [
  { value: ContractDocumentPackageKind.REPAIR, label: 'Ремонт', aliases: ['ремонт квартир'] },
  { value: ContractDocumentPackageKind.WINDOWS, label: 'Окна', aliases: ['окна'] },
  { value: ContractDocumentPackageKind.DOORS, label: 'Двери', aliases: ['двери'] },
  { value: ContractDocumentPackageKind.BLINDS, label: 'Жалюзи', aliases: ['жалюзи'] },
  {
    value: ContractDocumentPackageKind.CEILINGS,
    label: 'Потолки',
    aliases: ['натяжные потолки', 'потолки'],
  },
  { value: ContractDocumentPackageKind.FURNITURE, label: 'Мебель', aliases: ['мебель'] },
];

export const PACKAGE_STATUS_OPTIONS: EnumOption<ContractDocumentPackageStatus>[] = [
  {
    value: ContractDocumentPackageStatus.IN_PROGRESS,
    label: 'В проекте',
    aliases: ['в проекте', 'проект', 'черновик'],
  },
  {
    value: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
    label: 'Подписан',
    aliases: ['подписан', 'заключён', 'заключен', 'действует'],
  },
  { value: ContractDocumentPackageStatus.REFUSED, label: 'Отказ', aliases: ['отказ', 'отказался'] },
];

/** Пример строки в шаблоне. */
export const CRM_IMPORT_EXAMPLE_ROWS: Record<CrmImportKind, Record<string, string>> = {
  customers: {
    name: 'Иванов Иван Иванович',
    phones: '+7 (900) 123-45-67',
    email: 'ivanov@example.ru',
    company: '',
    address: 'Мурманск, ул. Ленина, 1',
    objectAddress: 'Мурманск, ул. Полярные Зори, 10',
    source: 'Рекомендация',
    status: 'Клиент',
    stage: 'Выиграна',
    dealValue: '350000',
    manager: '',
    inn: '',
    ogrn: '',
    notes: 'Пример строки — удалите перед заполнением',
  },
  measurements: {
    customerName: 'Иванов Иван Иванович',
    phone: '+7 (900) 123-45-67',
    receptionDate: '15.01.2026',
    executionDate: '17.01.2026',
    address: 'Мурманск, ул. Полярные Зори, 10',
    direction: 'Ремонт',
    manager: '',
    surveyor: '',
    status: 'Выполнен',
    preferredTime: 'будни после 18:00',
    comments: 'Пример строки — удалите перед заполнением',
  },
  contracts: {
    number: 'Р-2026/015',
    date: '20.01.2026',
    kind: 'Ремонт',
    customerName: 'Иванов Иван Иванович',
    phone: '+7 (900) 123-45-67',
    email: 'ivanov@example.ru',
    address: 'Мурманск, ул. Полярные Зори, 10',
    amount: '350000',
    status: 'Подписан',
    manager: '',
    comments: 'Пример строки — удалите перед заполнением',
  },
};
