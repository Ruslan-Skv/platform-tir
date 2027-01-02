import type { Metadata } from 'next';

/**
 * Иконки и манифест наследуются от корневого layout: там они собраны из профиля компании
 * («Настройки → Компания и бренд»), поэтому на доменах квизов значок тот же, что у основного сайта.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function QuizLayout({ children }: { children: React.ReactNode }) {
  return children;
}
