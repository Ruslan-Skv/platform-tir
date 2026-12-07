import type { PhotoTemplateConfig, TextZone } from './photo-template.types';

/**
 * Преднастройка фирменного макета ПСК («шаблон пск.png»): 3024×4032 — кадр фотографии с iPhone,
 * поверх которого накладывается рамка. Шапка (строки 0–173) и подвал (3853–4031) — белый
 * с прозрачностью ≈67%: под ними снимок просвечивает, как на готовых работах дизайнера.
 * Прозрачное окно, где снимок виден целиком, — строки 174–3852 на всю ширину.
 * Значения измерены по самому PNG.
 */
export const PSK_TEMPLATE_IMAGE = {
  url: '/images/photo-template/psk.png',
  width: 3024,
  height: 4032,
} as const;

/** Красный логотипа; иконки подвала и нижняя линия — его более тёмные/светлые оттенки. */
const PSK_ACCENT = '#f02d1f';

/** Текст подвала: зона между верхом подвала и красной линией (строки 4017+). */
function footerText(id: string, name: string, text: string, x: number, width: number): TextZone {
  return {
    id,
    type: 'text',
    name,
    enabled: false,
    x,
    y: 3872,
    width,
    height: 132,
    cover: null,
    text,
    fontFamily: 'Play',
    fontSize: 96,
    fontWeight: 400,
    italic: false,
    letterSpacing: 6,
    lineHeight: 1.2,
    multiline: false,
    color: '#000000',
    align: 'left',
    vAlign: 'middle',
  };
}

/**
 * Текстовые зоны выключены: пока сотрудник не включит зону, остаётся оригинальный текст из PNG.
 * Иначе новый текст рисовался бы шрифтом сайта и отличался бы от макета дизайнера —
 * фирменный шрифт нужно сначала загрузить в разделе.
 */
export function createPskPresetConfig(): PhotoTemplateConfig {
  return {
    version: 1,
    enabled: true,
    image: { ...PSK_TEMPLATE_IMAGE },
    backgroundColor: '#ffffff',
    colorReplacements: [
      { id: 'psk-bg', name: 'Фон', from: '#ffffff', to: '#ffffff', tolerance: 50, enabled: true },
      {
        id: 'psk-accent',
        name: 'Акцент',
        from: PSK_ACCENT,
        to: PSK_ACCENT,
        tolerance: 50,
        enabled: true,
      },
    ],
    photoWindow: { x: 0, y: 174, width: 3024, height: 3679, fit: 'cover' },
    fonts: [],
    zones: [
      {
        id: 'psk-title',
        type: 'text',
        name: 'Подпись в шапке',
        enabled: false,
        x: 668,
        y: 20,
        width: 2000,
        height: 124,
        cover: null,
        text: 'сеть салонов интерьера',
        fontFamily: 'Play',
        fontSize: 88,
        fontWeight: 400,
        italic: false,
        letterSpacing: 44,
        lineHeight: 1.2,
        multiline: false,
        color: '#000000',
        align: 'left',
        vAlign: 'middle',
      },
      footerText('psk-phone', 'Телефон', '60-12-70', 452, 600),
      footerText('psk-site', 'Сайт', 'psk-pobeda.ru', 1192, 800),
      footerText('psk-vk', 'ВК', 'pskpobeda', 2196, 720),
    ],
  };
}

/** Документ — фирменный макет ПСК: прежний формат с тем же PNG. */
export function isPskPresetDocument(document: unknown): boolean {
  if (typeof document !== 'object' || document === null) return false;
  const record = document as Partial<PhotoTemplateConfig>;
  return record.version === 1 && record.image?.url === PSK_TEMPLATE_IMAGE.url;
}
