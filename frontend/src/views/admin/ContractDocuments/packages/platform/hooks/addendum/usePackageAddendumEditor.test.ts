/**
 * Создание расчёта прямо из Д/с (см. usePackageAddendumEditor + usePackageEstimateCreateModal):
 * созданный расчёт прикрепляется к разделу активного Д/с по свежему списку пресетов
 * (замыкание редактора его ещё не видит) и попадает в объект договора.
 */
import { act, renderHook } from '@testing-library/react';

import { useRef, useState } from 'react';

import type {
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import { mergePackageFormData } from '../../form/normalize';
import type { PackageFormData } from '../../form/packageForm';
import { usePackageAddendumEditor } from './usePackageAddendumEditor';

jest.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user_1' } }),
}));
jest.mock('@/shared/api/service-catalog', () => ({
  getServiceCatalogCategory: async () => ({ items: [] }),
}));
jest.mock('@/shared/lib/hooks/useServiceCatalog', () => ({
  useServiceCatalog: () => ({
    data: { categories: [{ slug: 'steny', name: 'Стены' }] },
    isLoading: false,
  }),
  serviceCatalogCategoryQueryKey: (slug: string) => ['service-catalog-category', slug],
}));
jest.mock('@tanstack/react-query', () => ({ useQueries: () => [] }));

/** Сохранённые каталоги расчётов: что ушло на сервер после создания/правки. */
const mockPersisted: { items: ContractEstimatePreset[]; groups: ContractEstimateGroup[] }[] = [];
jest.mock(
  '@/views/admin/ContractDocuments/packages/pages/estimates/workspace/estimateWorkspacePersist',
  () => ({
    // Без сети, но с адресной синхроникой реальной функции: пресет получает группу объекта —
    // от этого зависит, примет ли его слот Д/с.
    persistEstimateWorkspacePresets: async (
      items: ContractEstimatePreset[],
      groups: ContractEstimateGroup[]
    ) => {
      const { ensureEstimateObjectGroups } = jest.requireActual(
        '../../estimates/estimateObjectGroupSync'
      ) as typeof import('../../estimates/estimateObjectGroupSync');
      const synced = ensureEstimateObjectGroups(items, groups);
      mockPersisted.push(synced);
      return synced;
    },
  })
);

// Компоненты редактору нужны только для типов пропсов — их деревья тянут CSS-модули.
jest.mock('../../../families/product-like/addendum/ProductAddendumTab', () => ({
  ProductAddendumTab: () => null,
}));
jest.mock('../../editor/addendum/PackageAddendumEstimateBlock', () => ({
  PackageAddendumEstimateBlock: () => null,
}));

const groups: ContractEstimateGroup[] = [
  { id: 'g1', title: 'Москва, ул. Ленина, 1', updatedAt: '2026-01-01T00:00:00.000Z' },
];

type MountOptions = {
  packageKind?: 'REPAIR' | 'WINDOWS';
  /** Объект Д/с: id группы либо «Вне объекта». */
  objectKey?: string;
};

/** Колбэки контроллера, которые редактор вызывает после сохранения расчёта. */
type ControllerCalls = {
  edited: string[];
  trashed: string[];
  persistedPackage: ReturnType<typeof jest.fn>;
};

function mountEditor({ packageKind = 'REPAIR', objectKey = 'g1' }: MountOptions = {}) {
  mockPersisted.length = 0;
  const calls: ControllerCalls = { edited: [], trashed: [], persistedPackage: jest.fn() };
  const { result } = renderHook(() => {
    const base = mergePackageFormData({});
    const [form, setFormState] = useState<PackageFormData>(() => ({
      ...base,
      customer: { ...base.customer, fullName: 'Иванов Иван' },
    }));
    // Каталог расчётов живёт в state контроллера — модалка обновляет его после сохранения.
    const [estimatePresets, setEstimatePresets] = useState<ContractEstimatePreset[]>([]);
    const formRef = useRef(form);
    const editor = usePackageAddendumEditor({
      activeAddendumSlot: 1,
      form,
      formRef,
      // Договор подписан — обычное состояние вкладки Д/с.
      signedDocsLocked: true,
      isProductDirectionPackage: packageKind === 'WINDOWS',
      contractEstimateObjectKey: objectKey,
      estimateGroups: groups,
      estimatePresets,
      attachableAddendumEstimatePresets: [],
      attachableAddendumExcludedEstimatePresets: [],
      addendumPresetsBlockedByObject: [],
      estimateUsageById: new Map(),
      addendumPresetToAttach: '',
      setAddendumPresetToAttach: jest.fn(),
      addendumExcludedPresetToAttach: '',
      setAddendumExcludedPresetToAttach: jest.fn(),
      draggingAddendumEstimatePresetId: null,
      setDraggingAddendumEstimatePresetId: jest.fn(),
      draggingAddendumExcludedEstimatePresetId: null,
      setDraggingAddendumExcludedEstimatePresetId: jest.fn(),
      patchAddendumDocumentDate: jest.fn(),
      setForm: setFormState,
      setDirty: jest.fn(),
      schedulePersistDebounced: calls.persistedPackage,
      touchPackageData: jest.fn(),
      packageKind,
      linkedCrmCustomerId: null,
      lockedEstimatePresetIds: new Set<string>(),
      setEstimatePresets,
      setEstimateGroups: jest.fn(),
      onPresetEdited: (presetId: string) => {
        calls.edited.push(presetId);
      },
      onTrashEmbeddedPreset: (presetId: string) => {
        calls.trashed.push(presetId);
      },
    });
    return { formRef, estimatePresets, editor };
  });
  return { result, calls };
}

type EditorResult = ReturnType<typeof mountEditor>['result'];

function createModel(result: EditorResult) {
  const model = result.current.editor.estimateBlockProps?.estimateCreate;
  if (!model) throw new Error('нет блока расчётов Д/с');
  return model;
}

/**
 * Создание расчёта из одной доп. работы (каталог не нужен) в указанный раздел Д/с.
 * Модель читается заново на каждом шаге — колбэки замыкаются на состояние своего рендера.
 */
async function createAddendumEstimate(
  result: EditorResult,
  mode: 'additional' | 'excluded',
  price: string
) {
  act(() => createModel(result).open(mode));
  act(() => createModel(result).toggleCategory('steny'));
  act(() => createModel(result).setCustomDraftField('steny', 'name', 'Шпаклёвка'));
  act(() => createModel(result).setCustomDraftField('steny', 'price', price));
  act(() => createModel(result).addCustomItem('steny'));
  act(() =>
    createModel(result).setTitleDraft(mode === 'excluded' ? 'Непроводимые' : 'Доп. работы')
  );
  await act(async () => {
    await createModel(result).save();
  });
  return createModel(result);
}

function activeSlot(result: EditorResult) {
  return result.current.formRef.current.addendumSlots[0];
}

describe('usePackageAddendumEditor: расчёт из Д/с', () => {
  it('созданный расчёт прикрепляется к «Смете дополнительных работ» с адресом объекта договора', async () => {
    const { result, calls } = mountEditor();
    const model = await createAddendumEstimate(result, 'additional', '250');

    expect(model.error).toBeNull();
    expect(activeSlot(result).selectedPresetIds).toHaveLength(1);
    expect(activeSlot(result).excludedSelectedPresetIds).toHaveLength(0);
    // Снимок слота посчитан по свежему пресету, которого не было в замыкании редактора.
    expect(activeSlot(result).snapshot?.total).toBe(250);
    // Адрес = заголовок объекта договора → расчёт попадает в тот же объект.
    expect(mockPersisted[0]!.items[0]!.objectAddress).toBe('Москва, ул. Ленина, 1');
    expect(calls.persistedPackage).toHaveBeenCalled();
  });

  it('раздел «Непроводимые работы»: расчёт прикрепляется только в excludedSelectedPresetIds', async () => {
    const { result } = mountEditor();
    const model = await createAddendumEstimate(result, 'excluded', '300');

    expect(model.error).toBeNull();
    expect(activeSlot(result).excludedSelectedPresetIds).toHaveLength(1);
    expect(activeSlot(result).selectedPresetIds).toHaveLength(0);
    expect(activeSlot(result).excludedSnapshot?.total).toBe(300);
  });

  it('«Вне объекта»: расчёт без адреса прикрепляется к Д/с', async () => {
    const { result } = mountEditor({ objectKey: '__ungrouped__' });
    const model = await createAddendumEstimate(result, 'additional', '100');

    expect(model.error).toBeNull();
    expect(activeSlot(result).selectedPresetIds).toHaveLength(1);
    expect(mockPersisted[0]!.items[0]!.objectAddress).toBe('');
  });

  it('правка прикреплённого расчёта сохраняет его id и уходит в onPresetEdited контроллера', async () => {
    const { result, calls } = mountEditor();
    await createAddendumEstimate(result, 'additional', '100');
    const createdId = activeSlot(result).selectedPresetIds[0]!;

    act(() => createModel(result).openEdit(result.current.estimatePresets[0]!));
    // id доп. работы генерируется при создании — берём из полей модалки.
    const customItemId = Object.keys(createModel(result).qtyBySlug['steny']!)[0]!;
    act(() => createModel(result).setQuantity('steny', customItemId, '3'));
    await act(async () => {
      await createModel(result).save();
    });

    expect(createModel(result).error).toBeNull();
    expect(calls.edited).toEqual([createdId]);
    expect(mockPersisted[1]!.items[0]).toMatchObject({ id: createdId, snapshot: { total: 300 } });
    // Правка не создаёт второй расчёт и не дублирует его в Д/с.
    expect(activeSlot(result).selectedPresetIds).toEqual([createdId]);
  });

  it('embedded-расчёт удаляется из Д/с и уходит в корзину', async () => {
    const { result, calls } = mountEditor({ packageKind: 'WINDOWS' });
    await createAddendumEstimate(result, 'additional', '100');
    const createdId = activeSlot(result).selectedPresetIds[0]!;
    expect(mockPersisted[0]!.items[0]!.embeddedInPackage).toBe(true);

    const block = result.current.editor.estimateBlockProps!;
    act(() => block.onDeleteEmbeddedPreset(createdId, 'additional'));

    expect(activeSlot(result).selectedPresetIds).toEqual([]);
    expect(calls.trashed).toEqual([createdId]);
  });

  it('обычный расчёт (Ремонт) кнопкой удаления не затрагивается — только открепление', async () => {
    const { result, calls } = mountEditor();
    await createAddendumEstimate(result, 'additional', '100');
    const createdId = activeSlot(result).selectedPresetIds[0]!;

    const block = result.current.editor.estimateBlockProps!;
    act(() => block.onDeleteEmbeddedPreset(createdId, 'additional'));

    expect(calls.trashed).toEqual([]);
    expect(activeSlot(result).selectedPresetIds).toEqual([createdId]);
  });
});
