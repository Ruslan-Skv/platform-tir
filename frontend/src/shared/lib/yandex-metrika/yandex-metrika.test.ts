/**
 * Трекер Метрики без загрузки tag.js: вызовы копятся в очереди `window.ym`, которую ведёт
 * официальная заглушка, — проверяем, что и в какой момент в неё попадает.
 */
import {
  YANDEX_METRIKA_GOALS,
  getYandexMetrikaCounterId,
  setYandexMetrikaVisitParams,
  startYandexMetrika,
  stopYandexMetrika,
  trackYandexMetrikaGoal,
  trackYandexMetrikaLeadForm,
} from './index';

const COUNTER_ID = 12345;

/** Вызовы, накопленные в очереди `window.ym`. */
function ymCalls(): unknown[][] {
  return window.ym?.a ?? [];
}

function callsWith(method: string): unknown[][] {
  return ymCalls().filter((call) => call[1] === method);
}

function sentGoals(): string[] {
  return callsWith('reachGoal').map((call) => String(call[2]));
}

beforeEach(() => {
  jest.useFakeTimers();
  delete window.ym;
});

afterEach(() => {
  // Отключение лишь планируется таймером — даём ему сработать, чтобы следующий тест
  // начинался с неподключённым счётчиком
  stopYandexMetrika(COUNTER_ID);
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe('getYandexMetrikaCounterId — номер из профиля важнее переменной сборки', () => {
  const original = process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID;

  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID;
    else process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID = original;
  });

  it('профиль → счётчик; пустой профиль → переменная сборки; ни того, ни другого — null', () => {
    process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID = '111';
    expect(getYandexMetrikaCounterId(' 42 ')).toBe(42);
    expect(getYandexMetrikaCounterId(null)).toBe(111);

    delete process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID;
    expect(getYandexMetrikaCounterId(null)).toBeNull();
    expect(getYandexMetrikaCounterId('abc')).toBeNull();
    expect(getYandexMetrikaCounterId('')).toBeNull();
  });
});

describe('цели Метрики', () => {
  it('без подключённого счётчика цель некому отправить', () => {
    trackYandexMetrikaGoal('order_submitted');

    expect(window.ym).toBeUndefined();
  });

  it('подключённый счётчик: цель попадает в очередь и уходит после загрузки скрипта', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaGoal('order_submitted');

    expect(callsWith('reachGoal')).toEqual([[COUNTER_ID, 'reachGoal', 'order_submitted']]);
  });

  it('доход цели уходит вместе с валютой', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaGoal('order_submitted', { order_price: 137700, currency: 'RUB' });

    expect(callsWith('reachGoal')).toEqual([
      [COUNTER_ID, 'reachGoal', 'order_submitted', { order_price: 137700, currency: 'RUB' }],
    ]);
  });

  it('после отключения счётчика цели не отправляются', () => {
    startYandexMetrika(COUNTER_ID);
    stopYandexMetrika(COUNTER_ID);
    jest.runOnlyPendingTimers();

    trackYandexMetrikaGoal('order_submitted');

    expect(sentGoals()).toEqual([]);
  });

  it('заявка из формы — цель этой формы и общая цель «любая заявка»', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaLeadForm(YANDEX_METRIKA_GOALS.measurementFormSent);

    expect(sentGoals()).toEqual(['measurement_form_sent', 'lead_form_sent']);
  });
});

describe('параметры визита', () => {
  it('при работающем счётчике уходят сразу', () => {
    startYandexMetrika(COUNTER_ID);

    setYandexMetrikaVisitParams({ Авторизован: 'нет' });

    expect(callsWith('params')).toEqual([[COUNTER_ID, 'params', { Авторизован: 'нет' }]]);
  });

  it('заданные до подключения счётчика уходят одним вызовом при подключении', () => {
    setYandexMetrikaVisitParams({ Авторизован: 'да', Роль: 'USER' });
    setYandexMetrikaVisitParams({ 'Страница 404': '/no-such-page' });
    expect(window.ym).toBeUndefined();

    startYandexMetrika(COUNTER_ID);

    expect(callsWith('params')).toEqual([
      [COUNTER_ID, 'params', { Авторизован: 'да', Роль: 'USER', 'Страница 404': '/no-such-page' }],
    ]);
  });

  it('после подключения уходят только новые параметры — отправленное не дублируется', () => {
    startYandexMetrika(COUNTER_ID);

    setYandexMetrikaVisitParams({ Авторизован: 'нет' });
    setYandexMetrikaVisitParams({ 'Страница 404': '/no-such-page' });

    expect(callsWith('params')).toEqual([
      [COUNTER_ID, 'params', { Авторизован: 'нет' }],
      [COUNTER_ID, 'params', { 'Страница 404': '/no-such-page' }],
    ]);
  });
});
