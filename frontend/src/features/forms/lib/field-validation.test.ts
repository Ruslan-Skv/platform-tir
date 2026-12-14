import {
  getEmailError,
  getNameError,
  getOptionalEmailError,
  getOptionalPhoneError,
  getPhoneError,
  getRequiredError,
} from './field-validation';

describe('getRequiredError', () => {
  it('пустое значение — ошибка с заданным текстом; пробелы вокруг не в счёт', () => {
    expect(getRequiredError('', 'Укажите адрес объекта')).toBe('Укажите адрес объекта');
    expect(getRequiredError('  ', 'Укажите адрес объекта')).toBe('Укажите адрес объекта');
    expect(getRequiredError(' Мурманск ', 'Укажите адрес объекта')).toBeNull();
  });
});

describe('getNameError', () => {
  it('пустое имя — ошибка, пробелы вокруг не в счёт', () => {
    expect(getNameError('')).toBe('Укажите имя');
    expect(getNameError('   ')).toBe('Укажите имя');
    expect(getNameError(' Анна ')).toBeNull();
  });
});

describe('getPhoneError', () => {
  it('пустой номер — ошибка', () => {
    expect(getPhoneError('')).toBe('Укажите номер телефона');
    expect(getPhoneError('   ')).toBe('Укажите номер телефона');
  });

  it('российский номер в любом написании — верен', () => {
    expect(getPhoneError('+7 (921) 555-12-34')).toBeNull();
    expect(getPhoneError('8(921)555-12-34')).toBeNull();
    expect(getPhoneError('9215551234')).toBeNull();
  });

  it('недописанный, слишком длинный и с чужим кодом — своя подсказка для каждого', () => {
    expect(getPhoneError('+7 (921) 555-12-')).toBe('Номер введён не полностью');
    expect(getPhoneError('+7 (921) 555-12-34-56')).toBe('В номере лишние цифры');
    expect(getPhoneError('+375 29 555 12 3')).toBe('Номер должен начинаться с +7 или 8');
  });
});

describe('getEmailError', () => {
  it('пустой email — «укажите», без собаки или домена — «опечатка»', () => {
    expect(getEmailError('')).toBe('Укажите email');
    expect(getEmailError('anna')).toBe('Похоже, в адресе опечатка — проверьте email');
    expect(getEmailError('anna@example')).toBe('Похоже, в адресе опечатка — проверьте email');
    expect(getEmailError('anna @example.com')).toBe('Похоже, в адресе опечатка — проверьте email');
  });

  it('настоящий адрес — верен, пробелы вокруг не в счёт', () => {
    expect(getEmailError('anna@example.com')).toBeNull();
    expect(getEmailError(' anna.petrova@example.co.ru ')).toBeNull();
  });
});

describe('необязательные контакты', () => {
  it('пустые — в порядке: поле можно оставить как есть', () => {
    expect(getOptionalEmailError('')).toBeNull();
    expect(getOptionalEmailError('   ')).toBeNull();
    expect(getOptionalPhoneError('')).toBeNull();
    expect(getOptionalPhoneError('   ')).toBeNull();
  });

  it('заполненные с опечаткой — та же подсказка, что у обязательных', () => {
    expect(getOptionalEmailError('anna@example')).toBe(
      'Похоже, в адресе опечатка — проверьте email'
    );
    expect(getOptionalPhoneError('+7 (921) 555-12-')).toBe('Номер введён не полностью');
  });

  it('заполненные верно — в порядке', () => {
    expect(getOptionalEmailError('anna@example.com')).toBeNull();
    expect(getOptionalPhoneError('+7 (921) 555-12-34')).toBeNull();
  });
});
