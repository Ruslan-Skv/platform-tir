import type { PhotoFraming } from '@/shared/api/photo';

export type PhotoProjectFormPageMessage = {
  type: 'success' | 'error';
  text: string;
};

export type PhotoProjectFormPhoto = {
  id: string;
  /** Готовый кадр на сервере; пусто, пока фото в рамке обрабатывается или не обработалось */
  imageUrl: string;
  /** Что показывать в сетке: локальное превью кадра или серверный вариант */
  previewUrl: string;
  /** Заполнено у фото, вставленного в рамку шаблона */
  framing?: PhotoFraming | null;
  /** Шаблон, в который вставлено фото; null — без рамки или фирменным макетом вне библиотеки */
  templateId?: string | null;
  originalImageUrl?: string | null;
  /** Фото ещё не привязано к объекту в базе: новый объект или идёт пакетная загрузка */
  pending?: boolean;
  /** Исходный файл в памяти — пока оригинал не сохранился на сервере */
  file?: File;
  state?: 'processing' | 'ready' | 'error';
  error?: string;
};
