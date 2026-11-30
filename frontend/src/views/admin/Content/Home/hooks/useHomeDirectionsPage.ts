'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth';
import { apiFetch } from '@/shared/lib/api-fetch';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import { categories } from '@/widgets/home/lib/constants';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export type HomeDirectionNavLevel = 'item' | 'dropdown' | 'sub';

export interface AdminDirectionBinding {
  level: HomeDirectionNavLevel;
  id: string;
  name: string;
  href: string;
  parentName: string | null;
  /** Активен ли раздел в навигации (не скрыт). */
  isActive: boolean;
}

export interface AdminDirectionItem {
  slug: string;
  imageUrl: string | null;
  binding: AdminDirectionBinding | null;
  showProductCount: boolean;
  productCount: number | null;
}

/** Раздел навигации, доступный для привязки карточки. */
export interface AdminDirectionSectionOption {
  level: HomeDirectionNavLevel;
  id: string;
  name: string;
  href: string;
  parentName: string | null;
  /** Реальное количество товаров раздела; null — товаров нет. */
  productCount: number | null;
}

interface AdminDirectionsData {
  directions: AdminDirectionItem[];
  availableSections: AdminDirectionSectionOption[];
}

/** Черновик формы карточки: 'level:id' выбранного раздела ('' — без привязки) + чекбокс счётчика. */
export interface DirectionDraft {
  navValue: string;
  showProductCount: boolean;
}

function bindingToNavValue(binding: AdminDirectionBinding | null): string {
  return binding ? `${binding.level}:${binding.id}` : '';
}

export function useHomeDirectionsPage() {
  const { getAuthHeaders } = useAuth();
  const [data, setData] = useState<AdminDirectionsData | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DirectionDraft>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [successes, setSuccesses] = useState<Record<string, string | null>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const applyData = useCallback((next: AdminDirectionsData) => {
    setData(next);
    setDrafts(
      Object.fromEntries(
        next.directions.map((d) => [
          d.slug,
          { navValue: bindingToNavValue(d.binding), showProductCount: d.showProductCount },
        ])
      )
    );
  }, []);

  const fetchDirections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/admin/home/directions`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as AdminDirectionsData;
        applyData({
          directions: json.directions ?? [],
          availableSections: json.availableSections ?? [],
        });
      }
    } catch {
      console.error('Failed to load home directions');
    } finally {
      setLoading(false);
    }
  }, [applyData, getAuthHeaders]);

  useEffect(() => {
    fetchDirections();
  }, [fetchDirections]);

  /** Карта slug → imageUrl для превью (включая загруженные только что картинки). */
  const images: Record<string, string> = Object.fromEntries(
    (data?.directions ?? [])
      .map((d) => [d.slug, d.imageUrl ?? ''] as const)
      .filter(([, url]) => url !== '')
  );

  const previewUrl = (url: string) => (url ? publicUploadUrl(url) : null);

  const handleFileChange = async (slug: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrors((prev) => ({ ...prev, [slug]: null }));
    setSuccesses((prev) => ({ ...prev, [slug]: null }));
    setUploading(slug);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await apiFetch(`${API_URL}/admin/home/directions/upload/${slug}`, {
        method: 'POST',
        headers: getAuthHeaders() as Record<string, string>,
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrors((prev) => ({ ...prev, [slug]: err.message || 'Ошибка загрузки' }));
        return;
      }
      const json = (await res.json()) as { imageUrl: string };
      setData((prev) =>
        prev
          ? {
              ...prev,
              directions: prev.directions.map((d) =>
                d.slug === slug ? { ...d, imageUrl: json.imageUrl } : d
              ),
            }
          : prev
      );
      setSuccesses((prev) => ({
        ...prev,
        [slug]: `Картинка для «${categories.find((c) => c.slug === slug)?.name}» обновлена`,
      }));
    } catch {
      setErrors((prev) => ({ ...prev, [slug]: 'Ошибка подключения к серверу' }));
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  const setDraft = (slug: string, patch: Partial<DirectionDraft>) => {
    setDrafts((prev) => {
      const current: DirectionDraft = prev[slug] ?? { navValue: '', showProductCount: false };
      return { ...prev, [slug]: { ...current, ...patch } };
    });
  };

  /** Сохранение привязки и переключателя счётчика карточки. */
  const saveDirection = async (slug: string) => {
    const draft = drafts[slug];
    if (!draft) return;
    setErrors((prev) => ({ ...prev, [slug]: null }));
    setSuccesses((prev) => ({ ...prev, [slug]: null }));
    setSaving(slug);
    try {
      // Формат значения: 'level:id' (id может содержать любые символы — режем по первому двоеточию)
      const sep = draft.navValue.indexOf(':');
      const navLevel = sep >= 0 ? draft.navValue.slice(0, sep) : null;
      const navId = sep >= 0 ? draft.navValue.slice(sep + 1) : null;
      const res = await apiFetch(`${API_URL}/admin/home/directions/${slug}`, {
        method: 'PATCH',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          navLevel: navLevel ?? null,
          ...(navId ? { navId } : {}),
          showProductCount: draft.showProductCount,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrors((prev) => ({ ...prev, [slug]: err.message || 'Ошибка сохранения' }));
        return;
      }
      const updated = (await res.json()) as AdminDirectionItem;
      setData((prev) =>
        prev
          ? {
              ...prev,
              directions: prev.directions.map((d) => (d.slug === slug ? updated : d)),
            }
          : prev
      );
      setDrafts((prev) => ({
        ...prev,
        [slug]: {
          navValue: bindingToNavValue(updated.binding),
          showProductCount: updated.showProductCount,
        },
      }));
      setSuccesses((prev) => ({ ...prev, [slug]: 'Настройки карточки сохранены' }));
    } catch {
      setErrors((prev) => ({ ...prev, [slug]: 'Ошибка подключения к серверу' }));
    } finally {
      setSaving(null);
    }
  };

  const setFileInputRef = (slug: string, el: HTMLInputElement | null) => {
    fileInputRefs.current[slug] = el;
  };

  const triggerFileInput = (slug: string) => {
    fileInputRefs.current[slug]?.click();
  };

  return {
    data,
    images,
    drafts,
    loading,
    uploading,
    saving,
    errors,
    successes,
    previewUrl,
    handleFileChange,
    setDraft,
    saveDirection,
    setFileInputRef,
    triggerFileInput,
  };
}

export type HomeDirectionsPageModel = ReturnType<typeof useHomeDirectionsPage>;
