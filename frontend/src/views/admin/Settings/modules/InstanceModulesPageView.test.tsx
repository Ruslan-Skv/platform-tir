/**
 * Страница «Модули экземпляра»: переключатель сразу сохраняет состояние, сайдбар и кэш страниц
 * обновляются без перезагрузки, при ошибке переключатель возвращается. API и контексты подменены.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { InstanceModuleItem } from '@/shared/types/instance-modules';

import { InstanceModulesPageView } from './InstanceModulesPageView';

const mockUpdate = jest.fn();
const mockSetModules = jest.fn();
const mockRefresh = jest.fn();
const mockRevalidate = jest.fn();
let mockCanEdit = true;

const item = (overrides: Partial<InstanceModuleItem>): InstanceModuleItem => ({
  code: 'blinds',
  label: 'Жалюзи',
  description: 'Страница «Жалюзи» на сайте и её контент.',
  group: 'direction',
  enabled: true,
  updatedAt: null,
  updatedBy: null,
  ...overrides,
});

const ITEMS: InstanceModuleItem[] = [
  item({ code: 'blinds', label: 'Жалюзи' }),
  item({ code: 'windows', label: 'Окна', enabled: false }),
  item({ code: 'quiz', label: 'Квизы', group: 'tool' }),
];

function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./InstanceModulesPage.module.css', mockCssProxy);
jest.mock('../shared/SettingsPage.module.css', mockCssProxy);
jest.mock('@/shared/ui/admin/AdminFormMessage/AdminFormMessage.module.css', mockCssProxy);
jest.mock('@/shared/ui/admin/AdminSaveNotice/AdminSaveNotice.module.css', mockCssProxy);

jest.mock('@/shared/api/instance-modules', () => ({
  getAdminInstanceModules: jest.fn(async () => ITEMS),
  updateInstanceModule: (...args: unknown[]) => mockUpdate(...args),
}));
jest.mock('@/shared/api/site-public', () => ({
  revalidateSitePublicModules: (...args: unknown[]) => mockRevalidate(...args),
}));
jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useSitePublicConfig: () => ({ setModules: mockSetModules }),
  useInstanceModules: () => ({
    disabled: ['windows'],
    disabledResourceIds: ['admin.content.windows'],
    disabledPublicPaths: ['/windows'],
  }),
}));
jest.mock('@/features/admin/contexts/AdminAccessibleResourcesContext', () => ({
  useAdminAccessibleResources: () => ({ refresh: mockRefresh }),
}));
jest.mock('@/features/admin/hooks/useAdminSectionPermission', () => ({
  useAdminSectionPermission: () => ({ canEdit: mockCanEdit }),
}));

const MODULE_EFFECTIVE = {
  disabled: ['blinds', 'windows'],
  disabledResourceIds: ['admin.content.blinds', 'admin.content.windows'],
  disabledPublicPaths: ['/blinds', '/windows'],
};

describe('InstanceModulesPageView', () => {
  beforeEach(() => {
    mockUpdate.mockResolvedValue({ item: item({ enabled: false }), effective: MODULE_EFFECTIVE });
    mockCanEdit = true;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('показывает модули по группам с текущим состоянием', async () => {
    render(<InstanceModulesPageView />);

    expect(await screen.findByText('Жалюзи')).toBeInTheDocument();
    expect(screen.getByText('Направления бизнеса')).toBeInTheDocument();
    expect(screen.getByText('Инструменты админки')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Выключить «Жалюзи»' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Включить «Окна»' })).not.toBeChecked();
    expect(screen.getByTestId('instance-module-quiz')).toBeInTheDocument();
  });

  it('переключатель сохраняет изменение и обновляет сайдбар и кэш страниц', async () => {
    render(<InstanceSetupRender />);
    const toggle = await screen.findByRole('switch', { name: 'Выключить «Жалюзи»' });

    fireEvent.click(toggle);

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({ code: 'blinds', enabled: false })
    );
    // Оптимистично: переключатель сразу в новом состоянии
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Включить «Жалюзи»' })).not.toBeChecked()
    );
    expect(mockSetModules).toHaveBeenCalledWith(MODULE_EFFECTIVE);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    // Сбрасываем и старые, и новые выключенные пути: /blinds стал 404, /windows остался 404
    expect(mockRevalidate).toHaveBeenCalledWith(['/windows', '/blinds']);
  });

  it('при ошибке переключатель возвращается и показывается сообщение', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('Недостаточно прав'));
    render(<InstanceSetupRender />);

    fireEvent.click(await screen.findByRole('switch', { name: 'Выключить «Жалюзи»' }));

    expect(await screen.findByText('Недостаточно прав')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Выключить «Жалюзи»' })).toBeChecked();
    expect(mockSetModules).not.toHaveBeenCalled();
  });

  it('в режиме «только просмотр» переключатели недоступны', async () => {
    mockCanEdit = false;
    render(<InstanceSetupRender />);

    expect(await screen.findByRole('switch', { name: 'Выключить «Жалюзи»' })).toBeDisabled();
  });
});

/** Заглушка, чтобы не дублировать render в каждом тесте. */
function InstanceSetupRender() {
  return <InstanceModulesPageView />;
}
