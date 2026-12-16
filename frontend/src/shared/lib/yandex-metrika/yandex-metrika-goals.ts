import { trackYandexMetrikaGoal } from './yandex-metrika';

/**
 * Идентификаторы целей Метрики — JavaScript-события с теми же именами создаются в настройках
 * счётчика (Настройка → Цели → Добавить цель → «JavaScript-событие»). Только латиница, цифры
 * и подчёркивание: символы / \ & # ? = " Метрика в идентификаторе запрещает.
 */
export const YANDEX_METRIKA_GOALS = {
  /** Заявка через любую форму сайта — общая цель для рекламы и сводных отчётов */
  leadFormSent: 'lead_form_sent',
  /** «Записаться на замер» */
  measurementFormSent: 'measurement_form_sent',
  /** «Заказать звонок» */
  callbackFormSent: 'callback_form_sent',
  /** «Рассчитать стоимость» */
  quoteFormSent: 'quote_form_sent',
  /** «Письмо директору» */
  directorMessageSent: 'director_message_sent',
  /** «Обратная связь по сайту» */
  siteFeedbackSent: 'site_feedback_sent',
  /** Регистрация покупателя */
  signUp: 'sign_up',
  /** Вход покупателя */
  login: 'login',
  /** Отзыв о товаре */
  reviewSent: 'review_sent',
  /** Товар, комплектующее или услуга добавлены в корзину */
  addToCart: 'add_to_cart',
  /** Заказ отправлен менеджеру на проверку */
  orderSubmitted: 'order_submitted',
  /** Товар добавлен в избранное */
  addToWishlist: 'add_to_wishlist',
  /** Товар добавлен в сравнение */
  addToCompare: 'add_to_compare',
} as const;

export type YandexMetrikaLeadFormGoal =
  | typeof YANDEX_METRIKA_GOALS.measurementFormSent
  | typeof YANDEX_METRIKA_GOALS.callbackFormSent
  | typeof YANDEX_METRIKA_GOALS.quoteFormSent
  | typeof YANDEX_METRIKA_GOALS.directorMessageSent;

/** Заявка из формы сайта принята: цель этой формы и общая цель «любая заявка». */
export function trackYandexMetrikaLeadForm(goal: YandexMetrikaLeadFormGoal): void {
  trackYandexMetrikaGoal(goal);
  trackYandexMetrikaGoal(YANDEX_METRIKA_GOALS.leadFormSent);
}
