/**
 * Встроенная библиотека шрифтов — генерируется скриптом scripts/photo-template-assets/fetch-fonts.mjs
 * из Google Fonts (лицензия OFL; текст лицензии лежит рядом с файлами). Вручную не править.
 *
 * Каждый файл — одно начертание одного алфавита (кириллица или латиница), как в CSS Google Fonts;
 * файлы лежат в public/fonts/photo-templates/.
 */
export interface PresetFontFile {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  /** Диапазон символов файла — как unicode-range в CSS */
  unicodeRange: string;
  /** Путь от корня сайта */
  file: string;
}

export const PRESET_FONT_FILES: readonly PresetFontFile[] = [
  {
    family: 'Montserrat',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/montserrat/montserrat-400i-cyrillic.woff2',
  },
  {
    family: 'Montserrat',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/montserrat/montserrat-400i-latin.woff2',
  },
  {
    family: 'Montserrat',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/montserrat/montserrat-400-cyrillic.woff2',
  },
  {
    family: 'Montserrat',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/montserrat/montserrat-400-latin.woff2',
  },
  {
    family: 'Montserrat',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/montserrat/montserrat-600-cyrillic.woff2',
  },
  {
    family: 'Montserrat',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/montserrat/montserrat-600-latin.woff2',
  },
  {
    family: 'Montserrat',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/montserrat/montserrat-700-cyrillic.woff2',
  },
  {
    family: 'Montserrat',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/montserrat/montserrat-700-latin.woff2',
  },
  {
    family: 'Inter',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/inter/inter-400-cyrillic.woff2',
  },
  {
    family: 'Inter',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/inter/inter-400-latin.woff2',
  },
  {
    family: 'Inter',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/inter/inter-600-cyrillic.woff2',
  },
  {
    family: 'Inter',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/inter/inter-600-latin.woff2',
  },
  {
    family: 'Inter',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/inter/inter-700-cyrillic.woff2',
  },
  {
    family: 'Inter',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/inter/inter-700-latin.woff2',
  },
  {
    family: 'Roboto',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/roboto/roboto-400i-cyrillic.woff2',
  },
  {
    family: 'Roboto',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/roboto/roboto-400i-latin.woff2',
  },
  {
    family: 'Roboto',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/roboto/roboto-400-cyrillic.woff2',
  },
  {
    family: 'Roboto',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/roboto/roboto-400-latin.woff2',
  },
  {
    family: 'Roboto',
    weight: 500,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/roboto/roboto-500-cyrillic.woff2',
  },
  {
    family: 'Roboto',
    weight: 500,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/roboto/roboto-500-latin.woff2',
  },
  {
    family: 'Roboto',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/roboto/roboto-700-cyrillic.woff2',
  },
  {
    family: 'Roboto',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/roboto/roboto-700-latin.woff2',
  },
  {
    family: 'Open Sans',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/open-sans/open-sans-400i-cyrillic.woff2',
  },
  {
    family: 'Open Sans',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/open-sans/open-sans-400i-latin.woff2',
  },
  {
    family: 'Open Sans',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/open-sans/open-sans-400-cyrillic.woff2',
  },
  {
    family: 'Open Sans',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/open-sans/open-sans-400-latin.woff2',
  },
  {
    family: 'Open Sans',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/open-sans/open-sans-600-cyrillic.woff2',
  },
  {
    family: 'Open Sans',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/open-sans/open-sans-600-latin.woff2',
  },
  {
    family: 'Open Sans',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/open-sans/open-sans-700-cyrillic.woff2',
  },
  {
    family: 'Open Sans',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/open-sans/open-sans-700-latin.woff2',
  },
  {
    family: 'Raleway',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/raleway/raleway-400i-cyrillic.woff2',
  },
  {
    family: 'Raleway',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/raleway/raleway-400i-latin.woff2',
  },
  {
    family: 'Raleway',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/raleway/raleway-400-cyrillic.woff2',
  },
  {
    family: 'Raleway',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/raleway/raleway-400-latin.woff2',
  },
  {
    family: 'Raleway',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/raleway/raleway-600-cyrillic.woff2',
  },
  {
    family: 'Raleway',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/raleway/raleway-600-latin.woff2',
  },
  {
    family: 'Raleway',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/raleway/raleway-700-cyrillic.woff2',
  },
  {
    family: 'Raleway',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/raleway/raleway-700-latin.woff2',
  },
  {
    family: 'Rubik',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/rubik/rubik-400i-cyrillic.woff2',
  },
  {
    family: 'Rubik',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/rubik/rubik-400i-latin.woff2',
  },
  {
    family: 'Rubik',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/rubik/rubik-400-cyrillic.woff2',
  },
  {
    family: 'Rubik',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/rubik/rubik-400-latin.woff2',
  },
  {
    family: 'Rubik',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/rubik/rubik-600-cyrillic.woff2',
  },
  {
    family: 'Rubik',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/rubik/rubik-600-latin.woff2',
  },
  {
    family: 'Rubik',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/rubik/rubik-700-cyrillic.woff2',
  },
  {
    family: 'Rubik',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/rubik/rubik-700-latin.woff2',
  },
  {
    family: 'Manrope',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/manrope/manrope-400-cyrillic.woff2',
  },
  {
    family: 'Manrope',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/manrope/manrope-400-latin.woff2',
  },
  {
    family: 'Manrope',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/manrope/manrope-600-cyrillic.woff2',
  },
  {
    family: 'Manrope',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/manrope/manrope-600-latin.woff2',
  },
  {
    family: 'Manrope',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/manrope/manrope-700-cyrillic.woff2',
  },
  {
    family: 'Manrope',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/manrope/manrope-700-latin.woff2',
  },
  {
    family: 'Jost',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/jost/jost-400i-cyrillic.woff2',
  },
  {
    family: 'Jost',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/jost/jost-400i-latin.woff2',
  },
  {
    family: 'Jost',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/jost/jost-400-cyrillic.woff2',
  },
  {
    family: 'Jost',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/jost/jost-400-latin.woff2',
  },
  {
    family: 'Jost',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/jost/jost-600-cyrillic.woff2',
  },
  {
    family: 'Jost',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/jost/jost-600-latin.woff2',
  },
  {
    family: 'Jost',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/jost/jost-700-cyrillic.woff2',
  },
  {
    family: 'Jost',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/jost/jost-700-latin.woff2',
  },
  {
    family: 'Golos Text',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/golos-text/golos-text-400-cyrillic.woff2',
  },
  {
    family: 'Golos Text',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/golos-text/golos-text-400-latin.woff2',
  },
  {
    family: 'Golos Text',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/golos-text/golos-text-600-cyrillic.woff2',
  },
  {
    family: 'Golos Text',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/golos-text/golos-text-600-latin.woff2',
  },
  {
    family: 'Golos Text',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/golos-text/golos-text-700-cyrillic.woff2',
  },
  {
    family: 'Golos Text',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/golos-text/golos-text-700-latin.woff2',
  },
  {
    family: 'PT Sans',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/pt-sans/pt-sans-400i-cyrillic.woff2',
  },
  {
    family: 'PT Sans',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/pt-sans/pt-sans-400i-latin.woff2',
  },
  {
    family: 'PT Sans',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/pt-sans/pt-sans-400-cyrillic.woff2',
  },
  {
    family: 'PT Sans',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/pt-sans/pt-sans-400-latin.woff2',
  },
  {
    family: 'PT Sans',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/pt-sans/pt-sans-700-cyrillic.woff2',
  },
  {
    family: 'PT Sans',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/pt-sans/pt-sans-700-latin.woff2',
  },
  {
    family: 'Exo 2',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/exo-2/exo-2-400i-cyrillic.woff2',
  },
  {
    family: 'Exo 2',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/exo-2/exo-2-400i-latin.woff2',
  },
  {
    family: 'Exo 2',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/exo-2/exo-2-400-cyrillic.woff2',
  },
  {
    family: 'Exo 2',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/exo-2/exo-2-400-latin.woff2',
  },
  {
    family: 'Exo 2',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/exo-2/exo-2-600-cyrillic.woff2',
  },
  {
    family: 'Exo 2',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/exo-2/exo-2-600-latin.woff2',
  },
  {
    family: 'Exo 2',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/exo-2/exo-2-700-cyrillic.woff2',
  },
  {
    family: 'Exo 2',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/exo-2/exo-2-700-latin.woff2',
  },
  {
    family: 'Playfair Display',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/playfair-display/playfair-display-400i-cyrillic.woff2',
  },
  {
    family: 'Playfair Display',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/playfair-display/playfair-display-400i-latin.woff2',
  },
  {
    family: 'Playfair Display',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/playfair-display/playfair-display-400-cyrillic.woff2',
  },
  {
    family: 'Playfair Display',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/playfair-display/playfair-display-400-latin.woff2',
  },
  {
    family: 'Playfair Display',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/playfair-display/playfair-display-700-cyrillic.woff2',
  },
  {
    family: 'Playfair Display',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/playfair-display/playfair-display-700-latin.woff2',
  },
  {
    family: 'PT Serif',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/pt-serif/pt-serif-400i-cyrillic.woff2',
  },
  {
    family: 'PT Serif',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/pt-serif/pt-serif-400i-latin.woff2',
  },
  {
    family: 'PT Serif',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/pt-serif/pt-serif-400-cyrillic.woff2',
  },
  {
    family: 'PT Serif',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/pt-serif/pt-serif-400-latin.woff2',
  },
  {
    family: 'PT Serif',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/pt-serif/pt-serif-700-cyrillic.woff2',
  },
  {
    family: 'PT Serif',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/pt-serif/pt-serif-700-latin.woff2',
  },
  {
    family: 'Lora',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/lora/lora-400i-cyrillic.woff2',
  },
  {
    family: 'Lora',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/lora/lora-400i-latin.woff2',
  },
  {
    family: 'Lora',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/lora/lora-400-cyrillic.woff2',
  },
  {
    family: 'Lora',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/lora/lora-400-latin.woff2',
  },
  {
    family: 'Lora',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/lora/lora-600-cyrillic.woff2',
  },
  {
    family: 'Lora',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/lora/lora-600-latin.woff2',
  },
  {
    family: 'Lora',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/lora/lora-700-cyrillic.woff2',
  },
  {
    family: 'Lora',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/lora/lora-700-latin.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 400,
    style: 'italic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-400i-cyrillic.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 400,
    style: 'italic',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-400i-latin.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-400-cyrillic.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-400-latin.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 600,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-600-cyrillic.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 600,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-600-latin.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-700-cyrillic.woff2',
  },
  {
    family: 'Cormorant Garamond',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/cormorant-garamond/cormorant-garamond-700-latin.woff2',
  },
  {
    family: 'Prata',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/prata/prata-400-cyrillic.woff2',
  },
  {
    family: 'Prata',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/prata/prata-400-latin.woff2',
  },
  {
    family: 'Bebas Neue',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/bebas-neue/bebas-neue-400-latin.woff2',
  },
  {
    family: 'Russo One',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/russo-one/russo-one-400-cyrillic.woff2',
  },
  {
    family: 'Russo One',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/russo-one/russo-one-400-latin.woff2',
  },
  {
    family: 'Unbounded',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/unbounded/unbounded-400-cyrillic.woff2',
  },
  {
    family: 'Unbounded',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/unbounded/unbounded-400-latin.woff2',
  },
  {
    family: 'Unbounded',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/unbounded/unbounded-700-cyrillic.woff2',
  },
  {
    family: 'Unbounded',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/unbounded/unbounded-700-latin.woff2',
  },
  {
    family: 'Comfortaa',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/comfortaa/comfortaa-400-cyrillic.woff2',
  },
  {
    family: 'Comfortaa',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/comfortaa/comfortaa-400-latin.woff2',
  },
  {
    family: 'Comfortaa',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/comfortaa/comfortaa-700-cyrillic.woff2',
  },
  {
    family: 'Comfortaa',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/comfortaa/comfortaa-700-latin.woff2',
  },
  {
    family: 'Tenor Sans',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/tenor-sans/tenor-sans-400-cyrillic.woff2',
  },
  {
    family: 'Tenor Sans',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/tenor-sans/tenor-sans-400-latin.woff2',
  },
  {
    family: 'Philosopher',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/philosopher/philosopher-400-cyrillic.woff2',
  },
  {
    family: 'Philosopher',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/philosopher/philosopher-400-latin.woff2',
  },
  {
    family: 'Philosopher',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/philosopher/philosopher-700-cyrillic.woff2',
  },
  {
    family: 'Philosopher',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/philosopher/philosopher-700-latin.woff2',
  },
  {
    family: 'Caveat',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/caveat/caveat-400-cyrillic.woff2',
  },
  {
    family: 'Caveat',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/caveat/caveat-400-latin.woff2',
  },
  {
    family: 'Caveat',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/caveat/caveat-700-cyrillic.woff2',
  },
  {
    family: 'Caveat',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/caveat/caveat-700-latin.woff2',
  },
  {
    family: 'Marck Script',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/marck-script/marck-script-400-cyrillic.woff2',
  },
  {
    family: 'Marck Script',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/marck-script/marck-script-400-latin.woff2',
  },
  {
    family: 'Lobster',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/lobster/lobster-400-cyrillic.woff2',
  },
  {
    family: 'Lobster',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/lobster/lobster-400-latin.woff2',
  },
  {
    family: 'Amatic SC',
    weight: 400,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/amatic-sc/amatic-sc-400-cyrillic.woff2',
  },
  {
    family: 'Amatic SC',
    weight: 400,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/amatic-sc/amatic-sc-400-latin.woff2',
  },
  {
    family: 'Amatic SC',
    weight: 700,
    style: 'normal',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    file: '/fonts/photo-templates/amatic-sc/amatic-sc-700-cyrillic.woff2',
  },
  {
    family: 'Amatic SC',
    weight: 700,
    style: 'normal',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    file: '/fonts/photo-templates/amatic-sc/amatic-sc-700-latin.woff2',
  },
];
