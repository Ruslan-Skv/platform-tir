import { getAddressError, getNameError, getPhoneError } from './measurement-validation';

describe('getNameError', () => {
  it('пустое имя — ошибка, пробелы вокруг не в счёт', () => {
    expect(getNameError('')).toBe('Укажите имя');
    expect(getNameError('   ')).toBe('Укажите имя');
    expect(getNameError(' Анна ')).toBeNull();
  });
});

describe('getAddressError', () => {
  it('пустой адрес — ошибка', () => {
    expect(getAddressError('')).toBe('Укажите адрес объекта');
    expect(getAddressError('  ')).toBe('Укажите адрес объекта');
    expect(getAddressError('Мурманск, ул. Ленина, 15')).toBeNull();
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
