import { contactPromptParts } from './contact-prompt';

describe('contactPromptParts — фраза с контактами компании для пустого состояния', () => {
  it('телефон и почта: «По вопросам звоните X или пишите на Y»', () => {
    expect(contactPromptParts('8 (8152) 60-12-70', 'mail@example.ru')).toEqual({
      hasPhone: true,
      hasEmail: true,
      before: 'По вопросам звоните ',
      between: ' или пишите на ',
      phoneHref: 'tel:+78152601270',
    });
  });

  it('только телефон — без «или пишите»', () => {
    expect(contactPromptParts('+7 900 000-00-00', '')).toMatchObject({
      hasPhone: true,
      hasEmail: false,
      before: 'По вопросам звоните ',
      between: '',
      phoneHref: 'tel:+79000000000',
    });
  });

  it('только почта — «пишите на»', () => {
    expect(contactPromptParts('', ' mail@example.ru ')).toMatchObject({
      hasPhone: false,
      hasEmail: true,
      before: 'По вопросам пишите на ',
      between: '',
      phoneHref: '',
    });
  });

  it('без контактов — пустая фраза, чтобы не оставлять висящее «По вопросам»', () => {
    expect(contactPromptParts('  ', '')).toEqual({
      hasPhone: false,
      hasEmail: false,
      before: '',
      between: '',
      phoneHref: '',
    });
  });
});
