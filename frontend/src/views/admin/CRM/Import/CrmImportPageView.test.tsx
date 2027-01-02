import { render, screen } from '@testing-library/react';

import type {
  CrmImportMeta,
  CrmImportPreview,
  CrmImportPreviewRow,
} from '@/shared/api/crm/admin-crm-import';

import { CrmImportPageView } from './CrmImportPageView';
import type { CrmImportPageModel } from './hooks/useCrmImportPage';

jest.mock('./CrmImportPage.module.css', () => ({
  page: 'page',
  header: 'header',
  title: 'title',
  subtitle: 'subtitle',
  subtitleSmall: 'subtitleSmall',
  hint: 'hint',
  notice: 'notice',
  error: 'error',
  tabs: 'tabs',
  tab: 'tab',
  tabActive: 'tabActive',
  panel: 'panel',
  panelHeader: 'panelHeader',
  fileRow: 'fileRow',
  fileLabel: 'fileLabel',
  fileLabelText: 'fileLabelText',
  file: 'file',
  previewBlock: 'previewBlock',
  summary: 'summary',
  summaryReady: 'summaryReady',
  summaryExisting: 'summaryExisting',
  summaryDuplicate: 'summaryDuplicate',
  summaryError: 'summaryError',
  tableWrapper: 'tableWrapper',
  table: 'table',
  colNumber: 'colNumber',
  colStatus: 'colStatus',
  colIssues: 'colIssues',
  cell: 'cell',
  rowError: 'rowError',
  status: 'status',
  statusReady: 'statusReady',
  statusExisting: 'statusExisting',
  statusDuplicate: 'statusDuplicate',
  statusError: 'statusError',
  issues: 'issues',
  issueError: 'issueError',
  issueWarning: 'issueWarning',
  match: 'match',
  options: 'options',
  optionLabel: 'optionLabel',
  actions: 'actions',
  primaryButton: 'primaryButton',
  secondaryButton: 'secondaryButton',
  results: 'results',
  runs: 'runs',
}));

const meta: CrmImportMeta = {
  kinds: [
    {
      id: 'customers',
      label: 'Клиенты',
      columns: [
        { key: 'name', label: 'Название', required: true, description: '' },
        { key: 'phones', label: 'Телефон', required: false, description: '' },
        { key: 'email', label: 'Email', required: false, description: '' },
      ],
      example: {},
    },
    { id: 'measurements', label: 'Замеры', columns: [], example: {} },
    { id: 'contracts', label: 'Договоры', columns: [], example: {} },
  ],
  options: { packageStatuses: [] },
  directories: { managers: [], directions: [] },
  limits: { maxFileBytes: 10, maxRows: 2000, previewRows: 500 },
};

const row = (number: number, patch: Partial<CrmImportPreviewRow> = {}): CrmImportPreviewRow => ({
  number,
  status: 'ready',
  values: { name: `Клиент ${number}`, phones: null, email: null },
  issues: [],
  match: { type: 'none', label: '' },
  ...patch,
});

const preview: CrmImportPreview = {
  kind: 'customers',
  fileName: 'клиенты.xlsx',
  sheetName: 'Лист 1',
  headers: ['Название', 'Телефон', 'Email', 'Лишняя'],
  mapping: [
    { header: 'Название', key: 'name', label: 'Название' },
    { header: 'Телефон', key: 'phones', label: 'Телефон' },
    { header: 'Email', key: 'email', label: 'Email' },
    { header: 'Лишняя', key: null, label: null },
  ],
  unmapped: ['Лишняя'],
  summary: {
    total: 3,
    ready: 1,
    existing: 1,
    duplicate: 0,
    error: 1,
    warnings: 1,
    newCustomers: 0,
  },
  rows: [
    row(1, {
      status: 'existing',
      match: { type: 'existing', label: 'Совпадает с карточкой «Иванов Иван Иванович»' },
    }),
    row(2),
    row(3, {
      status: 'error',
      issues: [{ severity: 'error', text: 'Телефон не распознан: «звоните»' }],
      match: { type: 'none', label: '' },
    }),
  ],
  truncated: false,
};

function model(patch: Partial<CrmImportPageModel> = {}): CrmImportPageModel {
  const noop = () => undefined;
  return {
    kind: 'customers',
    meta,
    metaError: null,
    file: new File(['x'], 'клиенты.xlsx'),
    fileInputKey: 0,
    preview: null,
    previewError: null,
    busy: null,
    existingCustomers: 'update',
    createCustomers: true,
    result: null,
    applyError: null,
    runs: [],
    canPreview: true,
    importableCount: 0,
    selectKind: jest.fn(),
    downloadTemplate: jest.fn(),
    chooseFile: jest.fn(),
    runPreview: jest.fn(noop),
    runApply: jest.fn(noop),
    setExistingCustomers: jest.fn(),
    setCreateCustomers: jest.fn(),
    ...patch,
  };
}

describe('CrmImportPageView', () => {
  it('без файла предлагает выбрать его и показывает колонки вида', () => {
    render(<CrmImportPageView model={model({ file: null, canPreview: false })} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Импорт из Excel');
    expect(screen.getByText('Скачать шаблон')).toBeInTheDocument();
    expect(screen.getByText(/Название \*, Телефон, Email/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Проверить файл' })).toBeDisabled();
  });

  it('предпросмотр: сводка, статусы строк, замечания и кнопка импорта с числом', () => {
    render(<CrmImportPageView model={model({ preview, importableCount: 2 })} />);
    // «уже есть» — в сводке и в бейдже строки
    expect(screen.getAllByText('уже есть')).toHaveLength(2);
    expect(screen.getByText('Совпадает с карточкой «Иванов Иван Иванович»')).toBeInTheDocument();
    expect(screen.getByText('Телефон не распознан: «звоните»')).toBeInTheDocument();
    expect(screen.getByText('Колонки не используются: Лишняя')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Импортировать 2' })).toBeEnabled();
    expect(screen.getByText('дополнять пустые поля')).toBeInTheDocument();
    // Неиспользуемая колонка не попадает в таблицу
    expect(screen.queryByRole('columnheader', { name: 'Лишняя' })).not.toBeInTheDocument();
  });

  it('для замеров — флажок создания клиентов вместо политики', () => {
    render(
      <CrmImportPageView
        model={model({
          kind: 'measurements',
          preview: { ...preview, kind: 'measurements', unmapped: [] },
        })}
      />
    );
    expect(
      screen.getByLabelText('Создавать карточку клиента, если телефон не найден')
    ).toBeChecked();
    expect(screen.queryByText('дополнять пустые поля')).not.toBeInTheDocument();
  });

  it('ошибка чтения файла и журнал пуст', () => {
    render(
      <CrmImportPageView
        model={model({ previewError: 'В файле нет обязательных колонок: Название' })}
      />
    );
    expect(screen.getByText('В файле нет обязательных колонок: Название')).toBeInTheDocument();
    expect(screen.getByText('Импортов ещё не было')).toBeInTheDocument();
  });

  it('результаты импорта: счётчики и ошибки по строкам', () => {
    render(
      <CrmImportPageView
        model={model({
          preview: null,
          file: null,
          result: {
            runId: 'run-1',
            kind: 'customers',
            summary: { total: 3, created: 1, updated: 1, skipped: 0, failed: 1 },
            rows: [
              { number: 1, status: 'created', message: 'Карточка создана' },
              { number: 2, status: 'updated', message: 'Карточка дополнена' },
              { number: 3, status: 'error', message: 'Статус «VIP» не распознан' },
            ],
          },
          runs: [
            {
              id: 'run-1',
              kind: 'customers',
              kindLabel: 'Клиенты',
              fileName: 'клиенты.xlsx',
              total: 3,
              created: 1,
              updated: 1,
              skipped: 0,
              failed: 1,
              errors: [{ row: 3, message: 'x' }],
              createdBy: 'Петров Пётр',
              createdAt: '2026-01-20T10:00:00.000Z',
            },
          ],
        })}
      />
    );
    expect(screen.getByText('Результаты импорта')).toBeInTheDocument();
    expect(screen.getByText(/Статус «VIP» не распознан/)).toBeInTheDocument();
    expect(screen.getByText('Петров Пётр')).toBeInTheDocument();
    expect(screen.getByText('+1 / ~1 / −0 / !1')).toBeInTheDocument();
  });
});
