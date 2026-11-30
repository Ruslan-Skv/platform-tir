import {
  DEFAULT_CONTACT_INFO_BLOCK_TEXT,
  buildContactInfoBlockHtml,
} from './contractTemplateContactInfoBlock';

describe('contractTemplateContactInfoBlock', () => {
  it('builds default block as plain paragraphs with contact info', () => {
    const html = buildContactInfoBlockHtml(DEFAULT_CONTACT_INFO_BLOCK_TEXT);
    expect(html).toMatch(/^<p>.+<\/p>$/);
    expect(html).toContain('«Письмо директору»');
    expect(html).toContain('601270.ru');
    expect(html).toContain('skvirya@mail.ru');
    expect(html).not.toContain('<a ');
  });

  it('turns each non-empty line into its own paragraph', () => {
    const html = buildContactInfoBlockHtml('Первая строка.\n\n  Вторая строка.  \r\nТретья.');
    expect(html).toBe('<p>Первая строка.</p>\n<p>Вторая строка.</p>\n<p>Третья.</p>');
  });

  it('escapes html special characters', () => {
    const html = buildContactInfoBlockHtml('Скобки <b> и "кавычки" & амперсанд');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('&quot;кавычки&quot;');
    expect(html).toContain('&amp; амперсанд');
  });

  it('returns empty string for blank input', () => {
    expect(buildContactInfoBlockHtml('   \n  \n')).toBe('');
    expect(buildContactInfoBlockHtml('')).toBe('');
  });
});
