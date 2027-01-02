import {
  buildContactInfoBlockHtml,
  buildContactInfoBlockText,
} from './contractTemplateContactInfoBlock';

describe('contractTemplateContactInfoBlock', () => {
  it('builds default block as plain paragraphs with contact info from the company profile', () => {
    const html = buildContactInfoBlockHtml(
      buildContactInfoBlockText({ domain: 'example.ru', email: 'mail@example.ru' })
    );
    expect(html).toMatch(/^<p>.+<\/p>$/);
    expect(html).toContain('«Письмо директору» на сайте example.ru');
    expect(html).toContain('на почту mail@example.ru');
    expect(html).not.toContain('<a ');
  });

  it('пустые контакты профиля не оставляют в тексте висящих «на сайте» и «на почту»', () => {
    expect(buildContactInfoBlockText({ domain: '', email: '' })).toBe(
      'Если у Вас возникли вопросы или жалобы при выполнении договора, вы можете отправить информацию об этом через форму «Письмо директору»'
    );
    expect(buildContactInfoBlockText({ domain: 'example.ru', email: '' })).toBe(
      'Если у Вас возникли вопросы или жалобы при выполнении договора, вы можете отправить информацию об этом через форму «Письмо директору» на сайте example.ru'
    );
    expect(buildContactInfoBlockText({ domain: '', email: 'mail@example.ru' })).toContain(
      'через форму «Письмо директору» или отправить информацию на почту mail@example.ru'
    );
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
