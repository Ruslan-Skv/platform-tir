'use client';

import { useCallback, useEffect, useState } from 'react';

import type {
  AdminBlindsCategory,
  AdminBlindsProduct,
  BlindsFaqItem,
  BlindsInfoCard,
  BlindsMaterialGroup,
  BlindsStep,
} from '@/shared/api/blinds';
import {
  deleteBlindsCategory,
  deleteBlindsProduct,
  getAdminBlindsCategories,
  getAdminBlindsProducts,
  getAdminBlindsSettings,
  updateAdminBlindsSettings,
  updateBlindsCategory,
  updateBlindsProduct,
  uploadBlindsImage,
} from '@/shared/api/blinds';
import type { HeroNote } from '@/shared/lib/hero-notes';
import {
  DEFAULT_BLINDS_HERO_NOTES,
  compactHeroNotes,
  toEditableHeroNotes,
} from '@/shared/lib/hero-notes';

export interface BlindsSettingsForm {
  title: string;
  subtitle: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  heroNotes: HeroNote[];
  heroImageUrl: string;
  advantagesShow: boolean;
  advantagesTitle: string;
  advantages: BlindsInfoCard[];
  comparisonShow: boolean;
  comparisonTitle: string;
  comparisonNote: string;
  comparisonShowMount: boolean;
  comparisonShowMaterial: boolean;
  comparisonShowControl: boolean;
  materialsShow: boolean;
  materialsTitle: string;
  materials: BlindsMaterialGroup[];
  materialsComparisonShow: boolean;
  materialsComparisonNote: string;
  stepsShow: boolean;
  steps: BlindsStep[];
  faq: BlindsFaqItem[];
  ctaTitle: string;
  ctaText: string;
  ctaBackgroundColor: string;
  ctaBackgroundImage: string;
  ctaBackgroundFit: string;
  ctaBackgroundImageOpacity: number;
  ctaTextColor: string;
  ctaShowButtons: boolean;
}

type MaterialItemTextField = 'name' | 'tagline' | 'description' | 'imageUrl';
type MaterialGroupTextField = 'name' | 'description';

/** Меняет местами элемент списка с соседним (direction: -1 — выше, 1 — ниже). */
function moveListItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}

/**
 * Приводит группы материалов к виду формы: у каждой карточки — значения
 * под все параметры группы (на сайте значения хранятся по порядку params).
 */
function toMaterialGroups(groups: BlindsMaterialGroup[] | null | undefined) {
  return (groups ?? []).map((group) => {
    const params = group.params ?? [];
    return {
      ...group,
      description: group.description ?? '',
      params,
      items: (group.items ?? []).map((item) => ({
        ...item,
        tagline: item.tagline ?? '',
        imageUrl: item.imageUrl ?? '',
        advantages: item.advantages ?? [],
        values: params.map((_, index) => item.values?.[index] ?? ''),
      })),
    };
  });
}

/**
 * Убирает из групп пустые параметры, а также карточки без названия или описания;
 * значения карточек пересобираются под оставшиеся параметры.
 */
function compactMaterials(groups: BlindsMaterialGroup[]): BlindsMaterialGroup[] {
  return groups
    .map((group) => {
      const params = group.params ?? [];
      const keptIndexes = params
        .map((label, index) => (label.trim() ? index : -1))
        .filter((index) => index >= 0);
      const items = (group.items ?? [])
        .map((item) => ({
          name: item.name.trim(),
          tagline: (item.tagline ?? '').trim(),
          description: item.description.trim(),
          imageUrl: (item.imageUrl ?? '').trim(),
          advantages: (item.advantages ?? []).map((advantage) => advantage.trim()).filter(Boolean),
          values: keptIndexes.map((index) => (item.values?.[index] ?? '').trim()),
        }))
        .filter((item) => item.name && item.description);
      return {
        name: group.name.trim(),
        description: (group.description ?? '').trim(),
        params: keptIndexes.map((index) => params[index]!.trim()),
        items,
      };
    })
    .filter((group) => group.name && group.items.length > 0);
}

export function useBlindsAdminPage() {
  const [categories, setCategories] = useState<AdminBlindsCategory[]>([]);
  const [products, setProducts] = useState<AdminBlindsProduct[]>([]);
  const [settingsForm, setSettingsForm] = useState<BlindsSettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingSettingsImage, setUploadingSettingsImage] = useState(false);
  const [uploadingCtaImage, setUploadingCtaImage] = useState(false);
  /** Ключ карточки материала («группа:карточка»), для которой загружается изображение */
  const [uploadingMaterialImage, setUploadingMaterialImage] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'category'; id: string; name: string; note?: string }
    | { kind: 'product'; id: string; name: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [categoriesData, productsData, settings] = await Promise.all([
        getAdminBlindsCategories(),
        getAdminBlindsProducts(),
        getAdminBlindsSettings(),
      ]);
      setCategories(categoriesData);
      setProducts(productsData);
      setSettingsForm({
        title: settings.title ?? '',
        subtitle: settings.subtitle ?? '',
        description: settings.description ?? '',
        seoTitle: settings.seoTitle ?? '',
        seoDescription: settings.seoDescription ?? '',
        heroNotes: toEditableHeroNotes(settings.heroNotes, DEFAULT_BLINDS_HERO_NOTES),
        heroImageUrl: settings.heroImageUrl ?? '',
        advantagesShow: settings.advantagesShow ?? true,
        advantagesTitle: settings.advantagesTitle ?? '',
        advantages: settings.advantages ?? [],
        comparisonShow: settings.comparisonShow ?? true,
        comparisonTitle: settings.comparisonTitle ?? '',
        comparisonNote: settings.comparisonNote ?? '',
        comparisonShowMount: settings.comparisonShowMount ?? true,
        comparisonShowMaterial: settings.comparisonShowMaterial ?? true,
        comparisonShowControl: settings.comparisonShowControl ?? true,
        materialsShow: settings.materialsShow ?? true,
        materialsTitle: settings.materialsTitle ?? '',
        materials: toMaterialGroups(settings.materials),
        materialsComparisonShow: settings.materialsComparisonShow ?? true,
        materialsComparisonNote: settings.materialsComparisonNote ?? '',
        stepsShow: settings.stepsShow ?? true,
        steps: settings.steps ?? [],
        faq: settings.faq ?? [],
        ctaTitle: settings.ctaTitle ?? '',
        ctaText: settings.ctaText ?? '',
        ctaBackgroundColor: settings.ctaBackgroundColor ?? '',
        ctaBackgroundImage: settings.ctaBackgroundImage ?? '',
        ctaBackgroundFit: settings.ctaBackgroundFit ?? 'contain',
        ctaBackgroundImageOpacity: settings.ctaBackgroundImageOpacity ?? 30,
        ctaTextColor: settings.ctaTextColor ?? '',
        ctaShowButtons: settings.ctaShowButtons ?? true,
      });
    } catch {
      showMessage('error', 'Ошибка загрузки раздела «Жалюзи»');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateSettingsField = (
    field: keyof BlindsSettingsForm,
    value: BlindsSettingsForm[keyof BlindsSettingsForm]
  ) => {
    setSettingsForm((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  const handleSaveSettings = async () => {
    if (!settingsForm) return;
    setSavingSettings(true);
    try {
      await updateAdminBlindsSettings({
        // Пустые строки отправляем как есть: бэкенд превращает их в null (очистка поля)
        title: settingsForm.title.trim(),
        subtitle: settingsForm.subtitle.trim(),
        description: settingsForm.description.trim(),
        heroImageUrl: settingsForm.heroImageUrl.trim(),
        seoTitle: settingsForm.seoTitle.trim(),
        seoDescription: settingsForm.seoDescription.trim(),
        heroNotes: compactHeroNotes(settingsForm.heroNotes),
        advantagesShow: settingsForm.advantagesShow,
        advantagesTitle: settingsForm.advantagesTitle.trim(),
        advantages: settingsForm.advantages
          .map((item) => ({ title: item.title.trim(), text: item.text.trim() }))
          .filter((item) => item.title && item.text),
        comparisonShow: settingsForm.comparisonShow,
        comparisonTitle: settingsForm.comparisonTitle.trim(),
        comparisonNote: settingsForm.comparisonNote.trim(),
        comparisonShowMount: settingsForm.comparisonShowMount,
        comparisonShowMaterial: settingsForm.comparisonShowMaterial,
        comparisonShowControl: settingsForm.comparisonShowControl,
        materialsShow: settingsForm.materialsShow,
        materialsTitle: settingsForm.materialsTitle.trim(),
        materials: compactMaterials(settingsForm.materials),
        materialsComparisonShow: settingsForm.materialsComparisonShow,
        materialsComparisonNote: settingsForm.materialsComparisonNote.trim(),
        stepsShow: settingsForm.stepsShow,
        steps: settingsForm.steps
          .map((step) => ({ title: step.title.trim(), description: step.description.trim() }))
          .filter((step) => step.title && step.description),
        faq: settingsForm.faq
          .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }))
          .filter((item) => item.question && item.answer),
        ctaTitle: settingsForm.ctaTitle.trim(),
        ctaText: settingsForm.ctaText.trim(),
        ctaBackgroundColor: settingsForm.ctaBackgroundColor.trim(),
        ctaBackgroundImage: settingsForm.ctaBackgroundImage.trim(),
        ctaBackgroundFit: settingsForm.ctaBackgroundFit,
        ctaBackgroundImageOpacity: Math.max(
          0,
          Math.min(100, settingsForm.ctaBackgroundImageOpacity)
        ),
        ctaTextColor: settingsForm.ctaTextColor.trim(),
        ctaShowButtons: settingsForm.ctaShowButtons,
      });
      showMessage('success', 'Настройки раздела сохранены');
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка сохранения настроек');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSettingsFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSettingsImage(true);
    try {
      const { imageUrl } = await uploadBlindsImage(file);
      updateSettingsField('heroImageUrl', imageUrl);
      showMessage('success', 'Изображение раздела загружено — не забудьте сохранить');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploadingSettingsImage(false);
      e.target.value = '';
    }
  };

  const handleCtaFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCtaImage(true);
    try {
      const { imageUrl } = await uploadBlindsImage(file);
      updateSettingsField('ctaBackgroundImage', imageUrl);
      showMessage('success', 'Фон блока загружен — не забудьте сохранить');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploadingCtaImage(false);
      e.target.value = '';
    }
  };

  // ===== Преимущества =====
  const addAdvantage = () =>
    setSettingsForm((prev) =>
      prev ? { ...prev, advantages: [...prev.advantages, { title: '', text: '' }] } : prev
    );
  const updateAdvantage = (index: number, field: 'title' | 'text', value: string) =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            advantages: prev.advantages.map((item, i) =>
              i === index ? { ...item, [field]: value } : item
            ),
          }
        : prev
    );
  const removeAdvantage = (index: number) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, advantages: prev.advantages.filter((_, i) => i !== index) } : prev
    );

  // ===== Материалы: общий помощник по изменению одной группы =====
  const patchMaterialGroup = useCallback(
    (groupIndex: number, patch: (group: BlindsMaterialGroup) => BlindsMaterialGroup) => {
      setSettingsForm((prev) =>
        prev
          ? {
              ...prev,
              materials: prev.materials.map((group, i) =>
                i === groupIndex ? patch(group) : group
              ),
            }
          : prev
      );
    },
    []
  );

  // ===== Материалы: группы =====
  const addMaterialGroup = () =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            materials: [...prev.materials, { name: '', description: '', params: [], items: [] }],
          }
        : prev
    );
  const updateMaterialGroup = (index: number, field: MaterialGroupTextField, value: string) =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            materials: prev.materials.map((group, i) =>
              i === index ? { ...group, [field]: value } : group
            ),
          }
        : prev
    );
  const removeMaterialGroup = (index: number) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, materials: prev.materials.filter((_, i) => i !== index) } : prev
    );
  const moveMaterialGroup = (index: number, direction: -1 | 1) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, materials: moveListItem(prev.materials, index, direction) } : prev
    );

  // ===== Материалы: параметры (строки таблицы сравнения) =====
  const addMaterialParam = (groupIndex: number) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      params: [...group.params, ''],
      items: group.items.map((item) => ({ ...item, values: [...item.values, ''] })),
    }));
  const updateMaterialParam = (groupIndex: number, paramIndex: number, value: string) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      params: group.params.map((param, i) => (i === paramIndex ? value : param)),
    }));
  const removeMaterialParam = (groupIndex: number, paramIndex: number) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      params: group.params.filter((_, i) => i !== paramIndex),
      items: group.items.map((item) => ({
        ...item,
        values: item.values.filter((_, i) => i !== paramIndex),
      })),
    }));
  const moveMaterialParam = (groupIndex: number, paramIndex: number, direction: -1 | 1) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      params: moveListItem(group.params, paramIndex, direction),
      items: group.items.map((item) => ({
        ...item,
        values: moveListItem(item.values, paramIndex, direction),
      })),
    }));

  // ===== Материалы: карточки =====
  const addMaterialItem = (groupIndex: number) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: [
        ...group.items,
        {
          name: '',
          tagline: '',
          description: '',
          imageUrl: '',
          advantages: [],
          values: group.params.map(() => ''),
        },
      ],
    }));
  const updateMaterialItem = (
    groupIndex: number,
    itemIndex: number,
    field: MaterialItemTextField,
    value: string
  ) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: group.items.map((item, i) => (i === itemIndex ? { ...item, [field]: value } : item)),
    }));
  const removeMaterialItem = (groupIndex: number, itemIndex: number) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: group.items.filter((_, i) => i !== itemIndex),
    }));
  const moveMaterialItem = (groupIndex: number, itemIndex: number, direction: -1 | 1) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: moveListItem(group.items, itemIndex, direction),
    }));
  /** Значение параметра группы в карточке (колонка таблицы сравнения). */
  const updateMaterialItemValue = (
    groupIndex: number,
    itemIndex: number,
    paramIndex: number,
    value: string
  ) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: group.items.map((item, i) =>
        i === itemIndex
          ? {
              ...item,
              values: item.values.map((itemValue, valueIndex) =>
                valueIndex === paramIndex ? value : itemValue
              ),
            }
          : item
      ),
    }));
  const addMaterialItemAdvantage = (groupIndex: number, itemIndex: number) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: group.items.map((item, i) =>
        i === itemIndex ? { ...item, advantages: [...item.advantages, ''] } : item
      ),
    }));
  const updateMaterialItemAdvantage = (
    groupIndex: number,
    itemIndex: number,
    advantageIndex: number,
    value: string
  ) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: group.items.map((item, i) =>
        i === itemIndex
          ? {
              ...item,
              advantages: item.advantages.map((advantage, advantageI) =>
                advantageI === advantageIndex ? value : advantage
              ),
            }
          : item
      ),
    }));
  const removeMaterialItemAdvantage = (
    groupIndex: number,
    itemIndex: number,
    advantageIndex: number
  ) =>
    patchMaterialGroup(groupIndex, (group) => ({
      ...group,
      items: group.items.map((item, i) =>
        i === itemIndex
          ? { ...item, advantages: item.advantages.filter((_, ai) => ai !== advantageIndex) }
          : item
      ),
    }));

  const handleMaterialItemImageSelect = async (
    groupIndex: number,
    itemIndex: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const key = `${groupIndex}:${itemIndex}`;
    setUploadingMaterialImage(key);
    try {
      const { imageUrl } = await uploadBlindsImage(file);
      updateMaterialItem(groupIndex, itemIndex, 'imageUrl', imageUrl);
      showMessage('success', 'Изображение материала загружено — не забудьте сохранить');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploadingMaterialImage(null);
      e.target.value = '';
    }
  };

  // ===== Этапы работ =====
  const addStep = () =>
    setSettingsForm((prev) =>
      prev ? { ...prev, steps: [...prev.steps, { title: '', description: '' }] } : prev
    );
  const updateStep = (index: number, field: 'title' | 'description', value: string) =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            steps: prev.steps.map((step, i) => (i === index ? { ...step, [field]: value } : step)),
          }
        : prev
    );
  const removeStep = (index: number) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, steps: prev.steps.filter((_, i) => i !== index) } : prev
    );

  // ===== FAQ =====
  const addFaqItem = () =>
    setSettingsForm((prev) =>
      prev ? { ...prev, faq: [...prev.faq, { question: '', answer: '' }] } : prev
    );
  const updateFaqItem = (index: number, field: 'question' | 'answer', value: string) =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            faq: prev.faq.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
          }
        : prev
    );
  const removeFaqItem = (index: number) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, faq: prev.faq.filter((_, i) => i !== index) } : prev
    );

  const handleToggleCategoryActive = async (category: AdminBlindsCategory) => {
    try {
      await updateBlindsCategory(category.id, { isActive: !category.isActive });
      setCategories((prev) =>
        prev.map((c) => (c.id === category.id ? { ...c, isActive: !category.isActive } : c))
      );
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка обновления категории');
    }
  };

  const handleToggleProductActive = async (product: AdminBlindsProduct) => {
    try {
      await updateBlindsProduct(product.id, { isActive: !product.isActive });
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, isActive: !product.isActive } : p))
      );
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка обновления изделия');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'category') {
        await deleteBlindsCategory(deleteTarget.id);
      } else {
        await deleteBlindsProduct(deleteTarget.id);
      }
      showMessage('success', 'Удалено');
      setDeleteTarget(null);
      loadAll();
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка удаления');
    } finally {
      setDeleting(false);
    }
  };

  return {
    categories,
    products,
    settingsForm,
    updateSettingsField,
    handleSaveSettings,
    savingSettings,
    uploadingSettingsImage,
    handleSettingsFileSelect,
    uploadingCtaImage,
    handleCtaFileSelect,
    addAdvantage,
    updateAdvantage,
    removeAdvantage,
    addMaterialGroup,
    updateMaterialGroup,
    removeMaterialGroup,
    moveMaterialGroup,
    addMaterialParam,
    updateMaterialParam,
    removeMaterialParam,
    moveMaterialParam,
    addMaterialItem,
    updateMaterialItem,
    removeMaterialItem,
    moveMaterialItem,
    updateMaterialItemValue,
    addMaterialItemAdvantage,
    updateMaterialItemAdvantage,
    removeMaterialItemAdvantage,
    uploadingMaterialImage,
    handleMaterialItemImageSelect,
    addStep,
    updateStep,
    removeStep,
    addFaqItem,
    updateFaqItem,
    removeFaqItem,
    loading,
    message,
    deleteTarget,
    setDeleteTarget,
    deleting,
    handleDelete,
    handleToggleCategoryActive,
    handleToggleProductActive,
  };
}

export type BlindsAdminPageModel = ReturnType<typeof useBlindsAdminPage>;
