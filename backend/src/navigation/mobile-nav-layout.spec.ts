import { MOBILE_NAV_SYSTEM_ITEMS } from './mobile-nav.constants';
import {
  type MobileNavSourceNavItem,
  type MobileNavSourceRow,
  normalizeMobileNavLabel,
  resolveMobileNavLayout,
} from './mobile-nav-layout';

const nav = (id: string, sortOrder: number, extra: Partial<MobileNavSourceNavItem> = {}) => ({
  id,
  name: `Раздел ${id}`,
  href: `/${id}`,
  sortOrder,
  isActive: true,
  ...extra,
});

const navRow = (
  navigationItemId: string,
  placement: string,
  sortOrder: number,
  extra: Partial<MobileNavSourceRow> = {},
): MobileNavSourceRow => ({
  kind: 'nav',
  navigationItemId,
  systemCode: null,
  placement,
  sortOrder,
  label: null,
  icon: null,
  ...extra,
});

const systemRow = (
  systemCode: string,
  placement: string,
  sortOrder: number,
): MobileNavSourceRow => ({
  kind: 'system',
  navigationItemId: null,
  systemCode,
  placement,
  sortOrder,
  label: null,
  icon: null,
});

const keys = (items: Array<{ key: string }>) => items.map((item) => item.key);

describe('resolveMobileNavLayout', () => {
  it('без строк собирает панель по умолчанию: разделы меню уходят в «Прочее»', () => {
    const layout = resolveMobileNavLayout([], [nav('catalog', 0), nav('windows', 1)]);

    expect(keys(layout.bottom)).toEqual(['system:compare', 'system:favorites', 'system:cart']);
    // Разделы меню — первыми в «Прочее», за ними служебные кнопки из реестра
    expect(keys(layout.more)).toEqual([
      'nav:catalog',
      'nav:windows',
      ...MOBILE_NAV_SYSTEM_ITEMS.filter((s) => s.defaultPlacement === 'more').map(
        (s) => `system:${s.code}`,
      ),
    ]);
  });

  it('сохранённая раскладка задаёт размещение и порядок кнопок обоих видов', () => {
    const layout = resolveMobileNavLayout(
      [
        navRow('furniture', 'bottom', 0),
        systemRow('cart', 'bottom', 1),
        navRow('catalog', 'bottom', 2),
        navRow('blog', 'more', 0, { label: 'Полезные статьи', icon: 'UsefulArticles' }),
        systemRow('measurement', 'more', 1),
      ],
      [nav('catalog', 0), nav('blog', 1), nav('furniture', 2)],
    );

    // Служебные кнопки без строки встают по умолчанию после явных
    expect(keys(layout.bottom)).toEqual([
      'nav:furniture',
      'system:cart',
      'nav:catalog',
      'system:compare',
      'system:favorites',
    ]);
    expect(keys(layout.more)).toEqual([
      'nav:blog',
      'system:measurement',
      'system:chat-support',
      'system:callback',
      'system:admin',
    ]);
    expect(layout.more[0]).toMatchObject({
      kind: 'nav',
      label: 'Полезные статьи',
      customLabel: 'Полезные статьи',
      icon: 'UsefulArticles',
      nav: { name: 'Раздел blog', href: '/blog' },
    });
    expect(layout.more[1]).toMatchObject({
      kind: 'system',
      label: 'Записаться на замер',
      customLabel: null,
      system: { code: 'measurement' },
    });
  });

  it('новый пункт меню без строки попадает в конец «Прочее» — и виден на телефоне сразу', () => {
    const layout = resolveMobileNavLayout(
      [navRow('catalog', 'bottom', 0), navRow('blog', 'more', 0)],
      [nav('catalog', 0), nav('blog', 1), nav('blinds', 2)],
    );

    const moreKeys = keys(layout.more);
    expect(moreKeys.slice(0, 2)).toEqual(['nav:blog', 'nav:blinds']);
    expect(moreKeys.slice(2)).toEqual(
      MOBILE_NAV_SYSTEM_ITEMS.filter((s) => s.defaultPlacement === 'more').map(
        (s) => `system:${s.code}`,
      ),
    );
    expect(layout.more[1]).toMatchObject({ placement: 'more', label: 'Раздел blinds' });
  });

  it('кнопки без строки идут после явных, даже при большом sortOrder явных', () => {
    const layout = resolveMobileNavLayout([systemRow('cart', 'bottom', 5000)], [nav('catalog', 0)]);

    expect(keys(layout.bottom)).toEqual(['system:cart', 'system:compare', 'system:favorites']);
  });

  it('скрытый в шапке пункт меню не попадает в мобильное меню', () => {
    const layout = resolveMobileNavLayout(
      [navRow('catalog', 'bottom', 0)],
      [nav('catalog', 0, { isActive: false }), nav('windows', 1)],
    );

    expect(keys(layout.bottom)).toEqual(['system:compare', 'system:favorites', 'system:cart']);
    expect(keys(layout.more)).toContain('nav:windows');
    expect(keys(layout.more)).not.toContain('nav:catalog');
  });

  it('строка без существующего пункта меню и неизвестная служебная кнопка пропускаются', () => {
    const layout = resolveMobileNavLayout(
      [navRow('deleted', 'bottom', 0), systemRow('legacy-code', 'bottom', 1)],
      [],
    );

    expect(keys(layout.bottom)).toEqual(['system:compare', 'system:favorites', 'system:cart']);
  });

  it('при повторах строк побеждает первая, некорректное размещение читается как «Прочее»', () => {
    const layout = resolveMobileNavLayout(
      [navRow('catalog', 'bottom', 0), navRow('catalog', 'more', 1), systemRow('cart', 'side', 2)],
      [nav('catalog', 0)],
    );

    expect(keys(layout.bottom)).toEqual(['nav:catalog', 'system:compare', 'system:favorites']);
    expect(keys(layout.more)).toContain('system:cart');
  });

  it('своя подпись обрезает пробелы, пустая — заменяется названием пункта меню', () => {
    const layout = resolveMobileNavLayout(
      [
        navRow('furniture', 'bottom', 0, { label: '  Мебель  ', icon: '' }),
        navRow('windows', 'bottom', 1, { label: '   ' }),
      ],
      [nav('furniture', 0, { name: 'Мебель на заказ' }), nav('windows', 1)],
    );

    expect(layout.bottom[0]).toMatchObject({
      label: 'Мебель',
      customLabel: 'Мебель',
      icon: null,
    });
    expect(layout.bottom[1]).toMatchObject({ label: 'Раздел windows', customLabel: null });
  });

  it('normalizeMobileNavLabel: null и пустая строка дают null', () => {
    expect(normalizeMobileNavLabel(null)).toBeNull();
    expect(normalizeMobileNavLabel(undefined)).toBeNull();
    expect(normalizeMobileNavLabel(' \t ')).toBeNull();
    expect(normalizeMobileNavLabel(' Потолки ')).toBe('Потолки');
  });
});
