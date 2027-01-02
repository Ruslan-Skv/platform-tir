import { COMPANY_LABELS } from '../labels';

/** Шаги мастера; порядок = порядок экранов. */
export const SETUP_STEPS = [
  { id: 'company', title: 'Компания' },
  { id: 'brand', title: 'Логотип и иконки' },
  { id: 'seller', title: 'Продавец в документах' },
  { id: 'done', title: 'Готово' },
] as const;

export const SETUP_LABELS = {
  title: 'Первичная настройка',
  subtitle:
    'Экземпляр ещё ничей: заполните название и контакты, загрузите логотип и укажите реквизиты продавца для договоров. Всё это потом меняется в «Настройках».',
  loading: 'Загрузка...',
  loadError: 'Не удалось загрузить данные для настройки',
  saveError: 'Ошибка сохранения',
  later: 'Заполнить позже',
  back: 'Назад',
  next: 'Сохранить и продолжить',
  saving: 'Сохранение...',
  skip: 'Пропустить шаг',
  finish: 'Перейти в админку',
  stepsAriaLabel: 'Шаги настройки',
  company: {
    hint: 'Название и город обязательны: они попадают в договоры, доставку, письма и заголовки сайта.',
  },
  seller: {
    hint: 'Эти сведения печатаются в договорах и актах и публикуются на странице /legal. Можно пропустить и заполнить позже: «Настройки → Информация о продавце».',
  },
  done: {
    title: 'Экземпляр настроен',
    text: 'Основное заполнено. Что сделать дальше:',
    company: 'Компания',
    brand: 'Логотип',
    brandUploaded: 'загружен',
    brandDefault: 'стандартный (текст)',
    seller: 'Продавец в документах',
    notFilled: 'не заполнено',
    nextStepsAriaLabel: 'Дальнейшие шаги',
    nextSteps: [
      {
        href: '/admin/settings/delivery',
        label: 'Доставка',
        hint: 'города, тарифы, стоимость грузчиков',
      },
      {
        href: '/admin/catalog',
        label: 'Каталог',
        hint: 'категории, товары, поставщики',
      },
      {
        href: '/admin/contract-documents/templates',
        label: 'Шаблоны документов',
        hint: 'договоры, акты, согласия — реквизиты подставятся сами',
      },
      {
        href: '/admin/settings/notification-channels',
        label: 'Каналы уведомлений',
        hint: 'куда приходят заявки с сайта и квизов',
      },
      {
        href: '/admin/settings/roles',
        label: 'Роли пользователей',
        hint: 'кто что видит в админке',
      },
    ],
  },
  imagesHint: COMPANY_LABELS.imagesHint,
} as const;
