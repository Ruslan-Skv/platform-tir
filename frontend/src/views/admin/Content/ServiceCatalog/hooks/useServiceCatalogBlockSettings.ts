'use client';

import { type ChangeEvent, useCallback, useEffect, useState } from 'react';

import type { ServiceCatalogHeroNote, ServiceCatalogStep } from '@/shared/api/service-catalog';
import {
  type AdminServiceCatalogBlock,
  getAdminServiceCatalogBlock,
  updateAdminServiceCatalogBlock,
} from '@/shared/api/service-catalog/admin-service-catalog-block';
import { uploadServiceCatalogImage } from '@/shared/api/service-catalog/admin-service-catalog-upload';

export interface ServiceCatalogBlockForm {
  title: string;
  subtitle: string;
  description: string;
  heroImageUrl: string;
  heroNotes: ServiceCatalogHeroNote[];
  seoTitle: string;
  seoDescription: string;
  steps: ServiceCatalogStep[];
  stepsCardTransparent: boolean;
  seoTextTitle: string;
  seoText: string;
  ctaTitle: string;
  ctaText: string;
  ctaBackgroundColor: string;
  ctaTextColor: string;
  ctaBackgroundImage: string;
  ctaBackgroundFit: string;
  ctaBackgroundImageOpacity: number;
  ctaShowButtons: boolean;
}

const MAX_HERO_NOTES = 4;
const MAX_STEPS = 6;

function blockToForm(block: AdminServiceCatalogBlock): ServiceCatalogBlockForm {
  return {
    title: block.title ?? '',
    subtitle: block.subtitle ?? '',
    description: block.description ?? '',
    heroImageUrl: block.heroImageUrl ?? '',
    heroNotes: Array.isArray(block.heroNotes) ? block.heroNotes : [],
    seoTitle: block.seoTitle ?? '',
    seoDescription: block.seoDescription ?? '',
    steps: Array.isArray(block.steps) ? block.steps : [],
    stepsCardTransparent: block.stepsCardTransparent !== false,
    seoTextTitle: block.seoTextTitle ?? '',
    seoText: block.seoText ?? '',
    ctaTitle: block.ctaTitle ?? '',
    ctaText: block.ctaText ?? '',
    ctaBackgroundColor: block.ctaBackgroundColor ?? '',
    ctaTextColor: block.ctaTextColor ?? '',
    ctaBackgroundImage: block.ctaBackgroundImage ?? '',
    ctaBackgroundFit: block.ctaBackgroundFit || 'contain',
    ctaBackgroundImageOpacity: block.ctaBackgroundImageOpacity ?? 30,
    ctaShowButtons: block.ctaShowButtons !== false,
  };
}

/** Пустая строка превращается в null — на сайте тогда показывается значение по умолчанию. */
function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : value;
}

export function useServiceCatalogBlockSettings() {
  const [form, setForm] = useState<ServiceCatalogBlockForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  // Какая картинка сейчас уходит на сервер: поле блока или фон этапа (по индексу)
  const [uploadingField, setUploadingField] = useState<
    'heroImageUrl' | 'ctaBackgroundImage' | null
  >(null);
  const [uploadingStepIndex, setUploadingStepIndex] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const block = await getAdminServiceCatalogBlock();
      setForm(blockToForm(block));
    } catch (error) {
      setMessage({
        type: 'err',
        text: error instanceof Error ? error.message : 'Не удалось загрузить настройки',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateField = useCallback(
    <K extends keyof ServiceCatalogBlockForm>(key: K, value: ServiceCatalogBlockForm[K]) => {
      setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    },
    []
  );

  const updateHeroNote = useCallback((index: number, patch: Partial<ServiceCatalogHeroNote>) => {
    setForm((prev) => {
      if (!prev) return prev;
      const heroNotes = prev.heroNotes.map((note, i) =>
        i === index ? { ...note, ...patch } : note
      );
      return { ...prev, heroNotes };
    });
  }, []);

  const addHeroNote = useCallback(() => {
    setForm((prev) => {
      if (!prev || prev.heroNotes.length >= MAX_HERO_NOTES) return prev;
      return { ...prev, heroNotes: [...prev.heroNotes, { icon: 'ShieldCheck', text: '' }] };
    });
  }, []);

  const removeHeroNote = useCallback((index: number) => {
    setForm((prev) => {
      if (!prev) return prev;
      return { ...prev, heroNotes: prev.heroNotes.filter((_, i) => i !== index) };
    });
  }, []);

  const updateStep = useCallback((index: number, patch: Partial<ServiceCatalogStep>) => {
    setForm((prev) => {
      if (!prev) return prev;
      const steps = prev.steps.map((step, i) => (i === index ? { ...step, ...patch } : step));
      return { ...prev, steps };
    });
  }, []);

  const addStep = useCallback(() => {
    setForm((prev) => {
      if (!prev || prev.steps.length >= MAX_STEPS) return prev;
      return {
        ...prev,
        steps: [...prev.steps, { title: '', description: '', backgroundImage: null }],
      };
    });
  }, []);

  const removeStep = useCallback((index: number) => {
    setForm((prev) => {
      if (!prev) return prev;
      return { ...prev, steps: prev.steps.filter((_, i) => i !== index) };
    });
  }, []);

  /**
   * Картинки сначала уходят файлами на сервер, в форму попадает путь /uploads/... (не base64):
   * встроенные в базу картинки раздували страницу /catalog/services до 5 МБ.
   */
  const handleFileSelect = useCallback(
    (field: 'heroImageUrl' | 'ctaBackgroundImage') => async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || uploadingField !== null || uploadingStepIndex !== null) return;
      setUploadingField(field);
      try {
        const { imageUrl } = await uploadServiceCatalogImage(file);
        updateField(field, imageUrl);
        setMessage({ type: 'ok', text: 'Изображение загружено — не забудьте сохранить' });
      } catch (error) {
        setMessage({
          type: 'err',
          text: error instanceof Error ? error.message : 'Не удалось загрузить изображение',
        });
      } finally {
        setUploadingField(null);
        e.target.value = '';
      }
    },
    [updateField, uploadingField, uploadingStepIndex]
  );

  /** Фоновая картинка карточки этапа — тоже файлом на сервер. */
  const handleStepFileSelect = useCallback(
    (index: number) => async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || uploadingField !== null || uploadingStepIndex !== null) return;
      setUploadingStepIndex(index);
      try {
        const { imageUrl } = await uploadServiceCatalogImage(file);
        updateStep(index, { backgroundImage: imageUrl });
        setMessage({ type: 'ok', text: 'Фон этапа загружен — не забудьте сохранить' });
      } catch (error) {
        setMessage({
          type: 'err',
          text: error instanceof Error ? error.message : 'Не удалось загрузить изображение',
        });
      } finally {
        setUploadingStepIndex(null);
        e.target.value = '';
      }
    },
    [updateStep, uploadingField, uploadingStepIndex]
  );

  const removeStepBackground = useCallback(
    (index: number) => {
      updateStep(index, { backgroundImage: null });
    },
    [updateStep]
  );

  const handleSave = useCallback(async () => {
    if (!form) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await updateAdminServiceCatalogBlock({
        title: form.title.trim() || 'Ремонт квартир',
        subtitle: emptyToNull(form.subtitle),
        description: emptyToNull(form.description),
        heroImageUrl: emptyToNull(form.heroImageUrl),
        heroNotes: form.heroNotes.filter((note) => note.text.trim() !== ''),
        seoTitle: emptyToNull(form.seoTitle),
        seoDescription: emptyToNull(form.seoDescription),
        steps: form.steps
          .filter((step) => step.title.trim() !== '')
          .map((step) => ({ ...step, backgroundImage: step.backgroundImage?.trim() || null })),
        stepsCardTransparent: form.stepsCardTransparent,
        seoTextTitle: emptyToNull(form.seoTextTitle),
        seoText: emptyToNull(form.seoText),
        ctaTitle: emptyToNull(form.ctaTitle),
        ctaText: emptyToNull(form.ctaText),
        ctaBackgroundColor: emptyToNull(form.ctaBackgroundColor),
        ctaTextColor: emptyToNull(form.ctaTextColor),
        ctaBackgroundImage: emptyToNull(form.ctaBackgroundImage),
        ctaBackgroundFit: form.ctaBackgroundFit,
        ctaBackgroundImageOpacity: form.ctaBackgroundImageOpacity,
        ctaShowButtons: form.ctaShowButtons,
      });
      setForm(blockToForm(saved));
      setMessage({ type: 'ok', text: 'Настройки сохранены' });
    } catch (error) {
      setMessage({
        type: 'err',
        text: error instanceof Error ? error.message : 'Не удалось сохранить настройки',
      });
    } finally {
      setSaving(false);
    }
  }, [form]);

  return {
    form,
    loading,
    saving,
    message,
    updateField,
    updateHeroNote,
    addHeroNote,
    removeHeroNote,
    updateStep,
    addStep,
    removeStep,
    handleFileSelect,
    handleStepFileSelect,
    removeStepBackground,
    handleSave,
    uploadingField,
    uploadingStepIndex,
    maxHeroNotes: MAX_HERO_NOTES,
    maxSteps: MAX_STEPS,
  };
}

export type ServiceCatalogBlockSettingsModel = ReturnType<typeof useServiceCatalogBlockSettings>;
