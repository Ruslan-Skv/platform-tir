/** Карточка шаблона: «Открыть редактор» — с текстом, остальные действия — иконками с подсказками. */
import { fireEvent, render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { AdminPhotoTemplate } from '@/shared/api/admin-photo';

import { TemplateCard } from './TemplateCard';

// Стили-модули в jest не транслируются: достаточно имён классов
function mockStyles() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}
jest.mock('./TemplateCard.module.css', mockStyles);
jest.mock('@/shared/ui/admin/AdminTableIconButton/AdminTableIconButton.module.css', mockStyles);
jest.mock('@/shared/ui/icons/CopyIcon.module.css', mockStyles);
jest.mock('@/shared/ui/icons/DeleteIcon.module.css', mockStyles);
// превью рисуется на canvas — для карточки достаточно пустышки
jest.mock('./TemplatePreviewThumb', () => ({ TemplatePreviewThumb: () => null }));
// ссылка без роутера Next
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

function makeTemplate(overrides: Partial<AdminPhotoTemplate> = {}): AdminPhotoTemplate {
  return {
    id: 'tpl-1',
    name: 'Рамка для объектов',
    document: {
      version: 2,
      canvas: { width: 3024, height: 4032, background: { type: 'color', color: '#ffffff' } },
      layers: [],
    },
    isEnabled: true,
    isDefault: false,
    sortOrder: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const ACTION_LABELS = [
  'Дублировать шаблон',
  'Выключить шаблон',
  'Сделать основным',
  'Скачать PNG',
  'Скачать файл шаблона',
  'Удалить шаблон',
];

function renderCard(overrides: Partial<AdminPhotoTemplate> = {}, busy = false) {
  const template = makeTemplate(overrides);
  const handlers = {
    onRename: jest.fn(),
    onDuplicate: jest.fn(),
    onToggleEnabled: jest.fn(),
    onMakeDefault: jest.fn(),
    onDelete: jest.fn(),
    onDownloadPng: jest.fn(),
    onDownloadFile: jest.fn(),
  };
  render(<TemplateCard template={template} busy={busy} {...handlers} />);
  return { template, handlers };
}

const iconButton = (label: string) => screen.getByRole('button', { name: label });

describe('TemplateCard', () => {
  it('«Открыть редактор» — единственная кнопка с текстом; шесть действий — иконками', () => {
    renderCard();
    const link = screen.getByRole('link', { name: 'Открыть редактор' });
    expect(link).toHaveAttribute('href', '/admin/content/photo-template/tpl-1');

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(ACTION_LABELS);
    for (const button of buttons) expect(button).toHaveTextContent('');
  });

  it('у каждой иконки — подсказка, начинающаяся с имени действия', () => {
    renderCard();
    const titles = Object.fromEntries(
      screen
        .getAllByRole('button')
        .map((button) => [button.getAttribute('aria-label'), button.title])
    );
    expect(titles['Дублировать шаблон']).toMatch(/^Дублировать — /);
    expect(titles['Выключить шаблон']).toMatch(/^Выключить — /);
    expect(titles['Сделать основным']).toMatch(/^Сделать основным — /);
    expect(titles['Скачать PNG']).toMatch(/^Скачать PNG — /);
    expect(titles['Скачать файл шаблона']).toMatch(/^Скачать файл шаблона — /);
    expect(titles['Удалить шаблон']).toMatch(/^Удалить — /);
  });

  it('иконки вызывают свои действия с этим шаблоном', () => {
    const { template, handlers } = renderCard();
    fireEvent.click(iconButton('Дублировать шаблон'));
    expect(handlers.onDuplicate).toHaveBeenCalledWith(template);
    fireEvent.click(iconButton('Выключить шаблон'));
    expect(handlers.onToggleEnabled).toHaveBeenCalledWith(template);
    fireEvent.click(iconButton('Сделать основным'));
    expect(handlers.onMakeDefault).toHaveBeenCalledWith(template);
    fireEvent.click(iconButton('Скачать PNG'));
    expect(handlers.onDownloadPng).toHaveBeenCalledWith(template);
    fireEvent.click(iconButton('Скачать файл шаблона'));
    expect(handlers.onDownloadFile).toHaveBeenCalledWith(template);
    fireEvent.click(iconButton('Удалить шаблон'));
    expect(handlers.onDelete).toHaveBeenCalledWith(template);
  });

  it('основной шаблон нельзя выключить, и «звезды» у него нет', () => {
    renderCard({ isDefault: true });
    expect(screen.getByText('Основной')).toBeInTheDocument();
    expect(iconButton('Выключить шаблон')).toBeDisabled();
    // выключенной кнопке браузер не показывает подсказку — её держит обёртка
    expect(iconButton('Выключить шаблон').parentElement).toHaveAttribute(
      'title',
      'Основной шаблон нельзя выключить — сначала назначьте другим основной'
    );
    expect(screen.queryByRole('button', { name: 'Сделать основным' })).not.toBeInTheDocument();
  });

  it('выключенный шаблон включается, а основным становится только после включения', () => {
    renderCard({ isEnabled: false });
    expect(screen.getByText('Выключен')).toBeInTheDocument();
    expect(iconButton('Включить шаблон')).toBeEnabled();
    const star = iconButton('Сделать основным');
    expect(star).toBeDisabled();
    expect(star.closest('span')).toHaveAttribute(
      'title',
      'Сначала включите шаблон: выключенный основным быть не может'
    );
  });

  it('пока с шаблоном выполняется действие, иконки выключены', () => {
    renderCard({}, true);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it('название сохраняется при уходе из поля, Esc возвращает прежнее', () => {
    const { template, handlers } = renderCard();
    const name = screen.getByLabelText('Название шаблона');
    fireEvent.change(name, { target: { value: 'Новая рамка' } });
    fireEvent.blur(name);
    expect(handlers.onRename).toHaveBeenCalledWith(template, 'Новая рамка');

    fireEvent.change(name, { target: { value: 'Черновик' } });
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(name).toHaveValue(template.name);
    expect(handlers.onRename).toHaveBeenCalledTimes(1);
  });
});
