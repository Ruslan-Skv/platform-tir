import type { CallbackFormData, QuoteFormData } from '../types/forms';

export interface CallbackFormProps {
  /** Возвращает, принята ли заявка: по успеху черновик очищается, по ошибке поля остаются заполненными */
  onSubmit: (data: CallbackFormData) => Promise<boolean>;
  loading?: boolean;
}

export interface QuoteFormProps {
  /** Опции для выбора (из админки). Если пусто — используется дефолтный список */
  options?: string[];
  /** Возвращает, принята ли заявка: по успеху черновик очищается, по ошибке поля остаются заполненными */
  onSubmit: (data: QuoteFormData) => Promise<boolean>;
  loading?: boolean;
}

export interface SuccessMessageProps {
  title: string;
  message: string;
  onClose: () => void;
}
