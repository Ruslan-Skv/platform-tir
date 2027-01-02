/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: true,
  devIndicators: false,
  sassOptions: {
    includePaths: ['./src/shared/styles'],
  },
  async redirects() {
    return [
      // «ДП» перенесён из CRM на верхний уровень — старые закладки ведём на новый адрес
      { source: '/admin/crm/dp', destination: '/admin/dp', permanent: true },
    ];
  },
  async rewrites() {
    const apiTarget = process.env.API_INTERNAL_URL || 'http://localhost:3001';
    return [
      // Браузер по умолчанию запрашивает /favicon.ico — отдаём favicon.svg
      { source: '/favicon.ico', destination: '/favicon.svg' },
      // Проксирование API: в Docker бэкенд доступен как backend:3001
      { source: '/api/v1/:path*', destination: `${apiTarget}/api/v1/:path*` },
      // Загрузки (бэйджи карточки и др.) — те же относительные URL, что и в проде за nginx
      { source: '/uploads/:path*', destination: `${apiTarget}/uploads/:path*` },
    ];
  },
  images: {
    formats: ['image/webp', 'image/avif'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'psk-pobeda.ru',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '436830.ru',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'www.436830.ru',
        pathname: '/**',
      },
    ],
  },
  async headers() {
    const isProd = process.env.NODE_ENV === 'production';
    // connect-src собираем из фактических origin'ов окружения, а не из разрешительного https:
    const connectOrigins = new Set(['self']);
    for (const raw of [
      process.env.NEXT_PUBLIC_API_URL,
      process.env.NEXT_PUBLIC_SITE_URL,
      'http://localhost:3001',
    ]) {
      if (!raw) continue;
      try {
        const u = new URL(raw);
        connectOrigins.add(u.origin);
        if (u.protocol === 'https:') connectOrigins.add(`wss://${u.host}`);
        if (u.protocol === 'http:') connectOrigins.add(`ws://${u.host}`);
      } catch {
        // невалидный URL окружения — пропускаем
      }
    }
    const connectSrc = [...connectOrigins].map((o) => (o === 'self' ? "'self'" : o));
    // в dev Next.js использует eval (React Refresh); в проде — запрещаем
    const scriptSrc = isProd ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'";
    // Яндекс.Метрика — только когда счётчик включён. Адреса — по документации Метрики
    // (https://yandex.ru/support/metrica/code/install-counter-csp.html): tag.js сам выбирает,
    // куда обращаться, и в режиме без сторонних cookie ходит на mc.yandex.md (запросы /cc и
    // iframe /metrika/match.html) — поэтому одного mc.yandex.ru мало. Вебвизор грузит скрипты
    // с того же списка, включая yastatic.net.
    // METRIKA_FROM_PROFILE=1 — образ на все экземпляры: номер счётчика приходит из профиля компании
    // во время работы, поэтому адреса Метрики разрешаем всегда, а не по переменной сборки
    const metrikaOrigins =
      process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID || process.env.METRIKA_FROM_PROFILE === '1'
        ? [
            'https://mc.yandex.ru',
            'https://mc.yandex.az',
            'https://mc.yandex.by',
            'https://mc.yandex.co.il',
            'https://mc.yandex.com',
            'https://mc.yandex.com.am',
            'https://mc.yandex.com.ge',
            'https://mc.yandex.com.tr',
            'https://mc.yandex.ee',
            'https://mc.yandex.fr',
            'https://mc.yandex.kg',
            'https://mc.yandex.kz',
            'https://mc.yandex.lt',
            'https://mc.yandex.lv',
            'https://mc.yandex.md',
            'https://mc.yandex.tj',
            'https://mc.yandex.tm',
            'https://mc.yandex.uz',
            'https://mc.webvisor.com',
            'https://mc.webvisor.org',
            'https://yastatic.net',
            // показ может уйти и на поддомен: префикс задаётся настройкой счётчика
            'https://*.mc.yandex.ru',
          ]
        : [];
    const metrikaSrc = metrikaOrigins.length ? ` ${metrikaOrigins.join(' ')}` : '';
    // К счётчикам Метрика подключается и по wss — тот же список без yastatic.net
    const metrikaWssSrc = metrikaOrigins
      .filter((origin) => !origin.includes('yastatic.net'))
      .map((origin) => origin.replace('https:', 'wss:'));
    // Вебвизор и карты кликов/ссылок/скроллинга вставляют iframe из blob:
    const metrikaFrameSrc = metrikaSrc ? `${metrikaSrc} blob:` : '';
    // Карты кликов/ссылок/скроллинга показывают страницу сайта во фрейме в интерфейсе Метрики
    const metrikaFrameAncestors =
      "frame-ancestors 'self' metrika.yandex.ru analytics.yandex.by analytics.yandex.com " +
      'analytics.yandex.com.tr analytics.yandex.kz analytics.yandex.ru metr.yandex.by metr.yandex.com ' +
      'metr.yandex.com.tr metr.yandex.kz metr.yandex.ru metrica.ya.ru metrica.yandex metrica.yandex.by ' +
      'metrica.yandex.com metrica.yandex.com.tr metrica.yandex.kz metrica.yandex.ru metrika.ya.ru ' +
      'metrika.yandex metrika.yandex.by metrika.yandex.com metrika.yandex.com.tr metrika.yandex.kz ' +
      'metrika.yandex.uz';
    const buildCsp = (frameAncestors) =>
      [
        "default-src 'self'",
        `script-src ${scriptSrc}${metrikaSrc}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data:",
        `connect-src ${connectSrc.join(' ')}${metrikaSrc}${metrikaWssSrc.length ? ` ${metrikaWssSrc.join(' ')}` : ''} http://localhost:* ws://localhost:*`,
        "media-src 'self' blob: https:",
        // Метрика вставляет iframe /metrika/match.html (mc.yandex.ru или mc.yandex.md)
        `frame-src 'self' https://oauth.yandex.ru https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://rutube.ru https://vk.com https://vkvideo.ru${metrikaFrameSrc}`,
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        frameAncestors,
      ].join('; ');
    // Админка и API остаются только во фреймах своего origin
    const csp = buildCsp("frame-ancestors 'self'");
    const cspPublic = buildCsp(metrikaSrc ? metrikaFrameAncestors : "frame-ancestors 'self'");

    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // camera/microphone — нужны онлайн-собраниям и удалённой помощи (WebRTC),
          // display-capture — захвату экрана (кнопка скриншота, собрания, удалённая помощь).
          // Доступ по-прежнему требует согласия пользователя в диалоге браузера.
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
          },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
      // Публичные страницы Метрика встраивает во фрейм для карт кликов/ссылок/скроллинга —
      // для них frame-ancestors из её документации. Совпадающее правило ниже перекрывает
      // CSP первого; админка и API остаются с 'self'
      ...(metrikaSrc
        ? [
            {
              source: '/((?!admin(?:/|$)|api/).*)',
              headers: [{ key: 'Content-Security-Policy', value: cspPublic }],
            },
          ]
        : []),
      // Статика public/ с фиксированными именами (фоны, иконки, шрифты):
      // сутки без immutable — повторные заходы без запросов к серверу,
      // а изменения после деплоя подхватываются в течение дня.
      // (именованные с хэшем /_next/static/* Next кэширует сам — immutable, год)
      {
        source: '/images/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
      {
        source: '/icons/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
    ];
  },
};

module.exports = nextConfig;
