import { formatContactPhoneHref } from '@/shared/lib/contacts';

export interface ContactPromptParts {
  hasPhone: boolean;
  hasEmail: boolean;
  /** «По вопросам звоните » / «По вопросам пишите на » / пусто, когда контактов нет */
  before: string;
  /** « или пишите на » — между телефоном и почтой, когда есть оба */
  between: string;
  phoneHref: string;
}

/**
 * Части фразы для пустого состояния «салоны не заполнены» — контакты компании из профиля:
 * «По вопросам звоните X или пишите на Y.», только телефон или только почта — короче.
 */
export function contactPromptParts(phone: string, email: string): ContactPromptParts {
  const hasPhone = Boolean(phone.trim());
  const hasEmail = Boolean(email.trim());
  return {
    hasPhone,
    hasEmail,
    before: hasPhone ? 'По вопросам звоните ' : hasEmail ? 'По вопросам пишите на ' : '',
    between: hasPhone && hasEmail ? ' или пишите на ' : '',
    phoneHref: hasPhone ? formatContactPhoneHref(phone) : '',
  };
}
