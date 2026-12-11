'use client';

import { useCallback, useEffect, useState } from 'react';

import type {
  AdminCeilingFabric,
  AdminCeilingManufacturer,
  StretchCeilingsComparisonItem,
  StretchCeilingsFaqItem,
  StretchCeilingsInfoCard,
  StretchCeilingsStep,
} from '@/shared/api/stretch-ceilings';
import {
  deleteCeilingFabric,
  deleteCeilingManufacturer,
  getAdminCeilingFabrics,
  getAdminCeilingManufacturers,
  getAdminStretchCeilingsSettings,
  updateAdminStretchCeilingsSettings,
  updateCeilingFabric,
  updateCeilingManufacturer,
  uploadStretchCeilingsImage,
} from '@/shared/api/stretch-ceilings';
import type { HeroNote } from '@/shared/lib/hero-notes';
import {
  DEFAULT_STRETCH_CEILINGS_HERO_NOTES,
  compactHeroNotes,
  toEditableHeroNotes,
} from '@/shared/lib/hero-notes';

/** Ключи списков карточек «заголовок + текст» в настройках. */
type InfoCardListKey = 'advantages' | 'constructions' | 'lighting';

/** Строковые поля строки сравнения (редактируются в админке). */
type ComparisonTextField = Exclude<keyof StretchCeilingsComparisonItem, 'isStretch'>;

export interface StretchCeilingsSettingsForm {
  title: string;
  subtitle: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  heroNotes: HeroNote[];
  heroImageUrl: string;
  advantagesShow: boolean;
  advantagesTitle: string;
  advantages: StretchCeilingsInfoCard[];
  comparisonShow: boolean;
  comparisonTitle: string;
  comparisonNote: string;
  comparisonItems: StretchCeilingsComparisonItem[];
  constructionsShow: boolean;
  constructionsTitle: string;
  constructions: StretchCeilingsInfoCard[];
  lightingShow: boolean;
  lightingTitle: string;
  lighting: StretchCeilingsInfoCard[];
  calcShow: boolean;
  calcTitle: string;
  calcNote: string;
  calcPricePerMeterBaget: number;
  calcPricePerCorner: number;
  calcPricePerLight: number;
  calcPricePerPipe: number;
  calcLightOptionPrice: number;
  calcCorniceOptionPrice: number;
  calcMinOrder: number;
  stepsShow: boolean;
  steps: StretchCeilingsStep[];
  faq: StretchCeilingsFaqItem[];
  ctaTitle: string;
  ctaText: string;
  ctaBackgroundColor: string;
  ctaBackgroundImage: string;
  ctaBackgroundFit: string;
  ctaBackgroundImageOpacity: number;
  ctaTextColor: string;
  ctaShowButtons: boolean;
}

const EMPTY_COMPARISON_ITEM: StretchCeilingsComparisonItem = {
  name: '',
  isStretch: true,
  installTime: '',
  labor: '',
  basePrep: '',
  heightLoss: '',
  moisture: '',
  surface: '',
  communications: '',
  repair: '',
  lifespan: '',
  costLevel: '',
};

export function useStretchCeilingsPage() {
  const [manufacturers, setManufacturers] = useState<AdminCeilingManufacturer[]>([]);
  const [fabrics, setFabrics] = useState<AdminCeilingFabric[]>([]);
  const [settingsForm, setSettingsForm] = useState<StretchCeilingsSettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingSettingsImage, setUploadingSettingsImage] = useState(false);
  const [uploadingCtaImage, setUploadingCtaImage] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'manufacturer'; id: string; name: string; note?: string }
    | { kind: 'fabric'; id: string; name: string }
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
      const [manufacturersData, fabricsData, settings] = await Promise.all([
        getAdminCeilingManufacturers(),
        getAdminCeilingFabrics(),
        getAdminStretchCeilingsSettings(),
      ]);
      setManufacturers(manufacturersData);
      setFabrics(fabricsData);
      setSettingsForm({
        title: settings.title ?? '',
        subtitle: settings.subtitle ?? '',
        description: settings.description ?? '',
        seoTitle: settings.seoTitle ?? '',
        seoDescription: settings.seoDescription ?? '',
        heroNotes: toEditableHeroNotes(settings.heroNotes, DEFAULT_STRETCH_CEILINGS_HERO_NOTES),
        heroImageUrl: settings.heroImageUrl ?? '',
        advantagesShow: settings.advantagesShow ?? true,
        advantagesTitle: settings.advantagesTitle ?? '',
        advantages: settings.advantages ?? [],
        comparisonShow: settings.comparisonShow ?? true,
        comparisonTitle: settings.comparisonTitle ?? '',
        comparisonNote: settings.comparisonNote ?? '',
        comparisonItems: settings.comparisonItems ?? [],
        constructionsShow: settings.constructionsShow ?? true,
        constructionsTitle: settings.constructionsTitle ?? '',
        constructions: settings.constructions ?? [],
        lightingShow: settings.lightingShow ?? true,
        lightingTitle: settings.lightingTitle ?? '',
        lighting: settings.lighting ?? [],
        calcShow: settings.calcShow ?? false,
        calcTitle: settings.calcTitle ?? '',
        calcNote: settings.calcNote ?? '',
        calcPricePerMeterBaget: settings.calcPricePerMeterBaget ?? 180,
        calcPricePerCorner: settings.calcPricePerCorner ?? 150,
        calcPricePerLight: settings.calcPricePerLight ?? 450,
        calcPricePerPipe: settings.calcPricePerPipe ?? 350,
        calcLightOptionPrice: settings.calcLightOptionPrice ?? 600,
        calcCorniceOptionPrice: settings.calcCorniceOptionPrice ?? 900,
        calcMinOrder: settings.calcMinOrder ?? 3000,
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
      showMessage('error', 'Ошибка загрузки раздела «Натяжные потолки»');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateSettingsField = (
    field: keyof StretchCeilingsSettingsForm,
    value: StretchCeilingsSettingsForm[keyof StretchCeilingsSettingsForm]
  ) => {
    setSettingsForm((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  const handleSaveSettings = async () => {
    if (!settingsForm) return;
    setSavingSettings(true);
    try {
      await updateAdminStretchCeilingsSettings({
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
        comparisonItems: settingsForm.comparisonItems
          .map((item) => ({
            name: item.name.trim(),
            isStretch: item.isStretch,
            installTime: item.installTime.trim(),
            labor: item.labor.trim(),
            basePrep: item.basePrep.trim(),
            heightLoss: item.heightLoss.trim(),
            moisture: item.moisture.trim(),
            surface: item.surface.trim(),
            communications: item.communications.trim(),
            repair: item.repair.trim(),
            lifespan: item.lifespan.trim(),
            costLevel: item.costLevel.trim(),
          }))
          .filter((item) => item.name),
        constructionsShow: settingsForm.constructionsShow,
        constructionsTitle: settingsForm.constructionsTitle.trim(),
        constructions: settingsForm.constructions
          .map((item) => ({ title: item.title.trim(), text: item.text.trim() }))
          .filter((item) => item.title && item.text),
        lightingShow: settingsForm.lightingShow,
        lightingTitle: settingsForm.lightingTitle.trim(),
        lighting: settingsForm.lighting
          .map((item) => ({ title: item.title.trim(), text: item.text.trim() }))
          .filter((item) => item.title && item.text),
        calcShow: settingsForm.calcShow,
        calcTitle: settingsForm.calcTitle.trim(),
        calcNote: settingsForm.calcNote.trim(),
        calcPricePerMeterBaget: settingsForm.calcPricePerMeterBaget,
        calcPricePerCorner: settingsForm.calcPricePerCorner,
        calcPricePerLight: settingsForm.calcPricePerLight,
        calcPricePerPipe: settingsForm.calcPricePerPipe,
        calcLightOptionPrice: settingsForm.calcLightOptionPrice,
        calcCorniceOptionPrice: settingsForm.calcCorniceOptionPrice,
        calcMinOrder: settingsForm.calcMinOrder,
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
      const { imageUrl } = await uploadStretchCeilingsImage(file);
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
      const { imageUrl } = await uploadStretchCeilingsImage(file);
      updateSettingsField('ctaBackgroundImage', imageUrl);
      showMessage('success', 'Фон блока загружен — не забудьте сохранить');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploadingCtaImage(false);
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

  // ===== Карточки «заголовок + текст» (преимущества, конструкции, свет) =====
  const addInfoCard = (list: InfoCardListKey) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, [list]: [...prev[list], { title: '', text: '' }] } : prev
    );
  const updateInfoCard = (
    list: InfoCardListKey,
    index: number,
    field: 'title' | 'text',
    value: string
  ) =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            [list]: prev[list].map((item, i) => (i === index ? { ...item, [field]: value } : item)),
          }
        : prev
    );
  const removeInfoCard = (list: InfoCardListKey, index: number) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, [list]: prev[list].filter((_, i) => i !== index) } : prev
    );

  // ===== Строки таблицы сравнения =====
  const addComparisonItem = () =>
    setSettingsForm((prev) =>
      prev
        ? { ...prev, comparisonItems: [...prev.comparisonItems, { ...EMPTY_COMPARISON_ITEM }] }
        : prev
    );
  const updateComparisonItem = (
    index: number,
    field: ComparisonTextField | 'isStretch',
    value: string | boolean
  ) =>
    setSettingsForm((prev) =>
      prev
        ? {
            ...prev,
            comparisonItems: prev.comparisonItems.map((item, i) =>
              i === index ? { ...item, [field]: value } : item
            ),
          }
        : prev
    );
  const removeComparisonItem = (index: number) =>
    setSettingsForm((prev) =>
      prev ? { ...prev, comparisonItems: prev.comparisonItems.filter((_, i) => i !== index) } : prev
    );

  const handleToggleManufacturerActive = async (manufacturer: AdminCeilingManufacturer) => {
    try {
      await updateCeilingManufacturer(manufacturer.id, { isActive: !manufacturer.isActive });
      setManufacturers((prev) =>
        prev.map((m) => (m.id === manufacturer.id ? { ...m, isActive: !manufacturer.isActive } : m))
      );
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка обновления производителя');
    }
  };

  const handleToggleFabricActive = async (fabric: AdminCeilingFabric) => {
    try {
      await updateCeilingFabric(fabric.id, { isActive: !fabric.isActive });
      setFabrics((prev) =>
        prev.map((f) => (f.id === fabric.id ? { ...f, isActive: !fabric.isActive } : f))
      );
    } catch (e) {
      showMessage('error', e instanceof Error ? e.message : 'Ошибка обновления фактуры');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'manufacturer') {
        await deleteCeilingManufacturer(deleteTarget.id);
      } else {
        await deleteCeilingFabric(deleteTarget.id);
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
    manufacturers,
    fabrics,
    settingsForm,
    updateSettingsField,
    handleSaveSettings,
    savingSettings,
    uploadingSettingsImage,
    handleSettingsFileSelect,
    uploadingCtaImage,
    handleCtaFileSelect,
    addStep,
    updateStep,
    removeStep,
    addFaqItem,
    updateFaqItem,
    removeFaqItem,
    addInfoCard,
    updateInfoCard,
    removeInfoCard,
    addComparisonItem,
    updateComparisonItem,
    removeComparisonItem,
    loading,
    message,
    deleteTarget,
    setDeleteTarget,
    deleting,
    handleDelete,
    handleToggleManufacturerActive,
    handleToggleFabricActive,
  };
}

export type StretchCeilingsAdminPageModel = ReturnType<typeof useStretchCeilingsPage>;
