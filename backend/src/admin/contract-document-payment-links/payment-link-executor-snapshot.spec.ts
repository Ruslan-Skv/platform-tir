import {
  buildExecutorSnapshot,
  findExecutorProfile,
  normalizeExecutorSnapshot,
  paymentQrsOfProfile,
  snapshotHasBankDetails,
} from './payment-link-executor-snapshot';

const profile = {
  title: 'ООО «Строй»',
  kind: 'COMPANY',
  companyName: 'ООО «Строй»',
  inn: '5190123456',
  kpp: '519001001',
  ogrn: '1025100000000',
  legalAddress: 'Мурманск, ул. Ленина, 1',
  bankName: 'Сбер',
  bankBik: '044525225',
  bankCorrAccount: '30101810500000000225',
  bankSettlementAccount: '40702810100000000000',
  defaultBankVariant: '1',
  bankName2: 'Альфа',
  bankBik2: '044525593',
  bankCorrAccount2: '30101810200000000593',
  bankSettlementAccount2: '40802810100000000001',
  email: 'buh@stroy.example',
  paymentQrs: [
    { url: '/uploads/qr/sbp.png', title: 'СБП' },
    { url: '', title: 'пустой' },
  ],
};

describe('buildExecutorSnapshot', () => {
  it('берёт карточку справочника по выбранному профилю пакета и QR из неё', () => {
    const snapshot = buildExecutorSnapshot({
      formExecutor: { selectedProfileTitle: 'ООО «Строй»', companyName: 'что-то старое' },
      profiles: [profile],
    });
    expect(snapshot).toMatchObject({
      title: 'ООО «Строй»',
      kind: 'COMPANY',
      companyName: 'ООО «Строй»',
      inn: '5190123456',
      bankName: 'Сбер',
      bik: '044525225',
      settlementAccount: '40702810100000000000',
      email: 'buh@stroy.example',
    });
    expect(snapshotHasBankDetails(snapshot)).toBe(true);
  });

  it('второй вариант банковских реквизитов, если он по умолчанию', () => {
    const snapshot = buildExecutorSnapshot({
      formExecutor: { selectedProfileTitle: 'ООО «Строй»' },
      profiles: [{ ...profile, defaultBankVariant: '2' }],
    });
    expect(snapshot.bankName).toBe('Альфа');
    expect(snapshot.settlementAccount).toBe('40802810100000000001');
  });

  it('без карточки — поля формы; пустой банк распознаётся как «нечем платить переводом»', () => {
    const snapshot = buildExecutorSnapshot({
      formExecutor: { companyName: 'ИП Иванов', inn: '519000000000', executorKind: 'ENTREPRENEUR' },
      profiles: [],
    });
    expect(snapshot).toMatchObject({
      companyName: 'ИП Иванов',
      inn: '519000000000',
      kind: 'ENTREPRENEUR',
    });
    expect(snapshotHasBankDetails(snapshot)).toBe(false);
  });

  it('единственная карточка справочника применяется, даже если профиль в пакете не выбран', () => {
    const snapshot = buildExecutorSnapshot({ formExecutor: {}, profiles: [profile] });
    expect(snapshot.companyName).toBe('ООО «Строй»');
  });

  it('поля формы дополняют карточку (банк вручную)', () => {
    const snapshot = buildExecutorSnapshot({
      formExecutor: { selectedProfileTitle: 'ООО «Строй»', email: '手动@example' },
      profiles: [{ ...profile, email: '' }],
    });
    expect(snapshot.email).toBe('手动@example');
  });
});

describe('findExecutorProfile', () => {
  const profiles = [
    { title: 'A', companyName: 'ООО «Альфа»', inn: '1' },
    { title: 'B', companyName: 'ООО «Бета»', inn: '2' },
  ];

  it('по названию, иначе по организации или ИНН', () => {
    expect(findExecutorProfile(profiles, { title: 'B' })?.title).toBe('B');
    expect(findExecutorProfile(profiles, { companyName: 'ООО «Бета»' })?.title).toBe('B');
    expect(findExecutorProfile(profiles, { inn: '1' })?.title).toBe('A');
    expect(findExecutorProfile(profiles, { title: 'нет', inn: '9' })).toBeNull();
    expect(findExecutorProfile([], { title: 'A' })).toBeNull();
  });
});

describe('paymentQrsOfProfile / normalizeExecutorSnapshot', () => {
  it('QR карточки: до двух, без пустых ссылок', () => {
    expect(paymentQrsOfProfile(profile)).toEqual([{ url: '/uploads/qr/sbp.png', title: 'СБП' }]);
    expect(paymentQrsOfProfile(null)).toEqual([]);
    expect(paymentQrsOfProfile({ paymentQrs: 'not-array' })).toEqual([]);
  });

  it('снимок из JSON: не объект — пустой снимок; поля обрезаются; неверный kind → null', () => {
    expect(normalizeExecutorSnapshot(null)).toEqual({
      title: '',
      kind: null,
      companyName: '',
      inn: '',
      kpp: '',
      ogrn: '',
      ogrnip: '',
      legalAddress: '',
      bankName: '',
      bik: '',
      corrAccount: '',
      settlementAccount: '',
      email: '',
    });
    expect(normalizeExecutorSnapshot([])).toMatchObject({ companyName: '' });
    expect(
      normalizeExecutorSnapshot({ companyName: 'x'.repeat(500), kind: 'OOO', bik: 12345 }),
    ).toMatchObject({
      companyName: 'x'.repeat(160),
      kind: null,
      bik: '12345',
    });
  });
});
