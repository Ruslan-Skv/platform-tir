import {
  formatInstallerSurname,
  formatSalaryOverpayAmount,
  isSalaryOverpaid,
} from './salaryOverpay';

describe('salaryOverpay: подпись переплаты по мастеру', () => {
  it('фамилия — первое слово имени мастера', () => {
    expect(formatInstallerSurname('Изместьев В.', 'inst-1')).toBe('Изместьев');
    expect(formatInstallerSurname('  Русаков   Олег  ', 'inst-2')).toBe('Русаков');
    expect(formatInstallerSurname('Иванов', 'inst-3')).toBe('Иванов');
  });

  it('мастер удалён из справочника — имя целиком; без имени — «Мастер»', () => {
    expect(formatInstallerSurname('Удалённый М.', null)).toBe('Удалённый М.');
    expect(formatInstallerSurname('Мастер удалён из справочника', null)).toBe(
      'Мастер удалён из справочника'
    );
    expect(formatInstallerSurname(null, 'inst-1')).toBe('Мастер');
    expect(formatInstallerSurname('   ', undefined)).toBe('Мастер');
  });

  it('сумма — целыми рублями; меньше рубля — с копейками', () => {
    // Неразрывные пробелы (Intl): сумма не разрывается при переносе в узкой колонке.
    const nbsp = '\u00A0';
    expect(formatSalaryOverpayAmount(5365.84)).toBe(`5${nbsp}366${nbsp}₽`);
    expect(formatSalaryOverpayAmount(30)).toBe(`30${nbsp}₽`);
    expect(formatSalaryOverpayAmount(0.3)).toBe(`0,30${nbsp}₽`);
  });

  it('бейдж — только при выдаче больше 100%', () => {
    expect(isSalaryOverpaid({ total: 67_042, paid: 72_378, paidPercent: 108 })).toBe(true);
    expect(isSalaryOverpaid({ total: 67_042, paid: 67_042, paidPercent: 100 })).toBe(false);
    expect(isSalaryOverpaid(null)).toBe(false);
  });
});
