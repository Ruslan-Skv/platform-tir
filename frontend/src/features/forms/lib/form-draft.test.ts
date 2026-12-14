import { clearFormDraft, loadFormDraft, saveFormDraft } from './form-draft';

const KEY = 'measurement';
const storageKey = 'form-draft:measurement';

describe('form-draft', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('записанный черновик читается обратно', () => {
    saveFormDraft(KEY, { name: 'Анна', phone: '+7 (921) 555-12-34' });

    expect(sessionStorage.getItem(storageKey)).toBe('{"name":"Анна","phone":"+7 (921) 555-12-34"}');
    expect(loadFormDraft(KEY)).toEqual({ name: 'Анна', phone: '+7 (921) 555-12-34' });
  });

  it('пустой черновик не хранится: все поля пустые — запись убирается', () => {
    saveFormDraft(KEY, { name: 'Анна', phone: '' });
    saveFormDraft(KEY, { name: '', phone: '' });

    expect(sessionStorage.getItem(storageKey)).toBeNull();
    expect(loadFormDraft(KEY)).toBeNull();
  });

  it('чужой или испорченный JSON — это «нет черновика», а не падение формы', () => {
    sessionStorage.setItem(storageKey, 'не json');
    expect(loadFormDraft(KEY)).toBeNull();

    sessionStorage.setItem(storageKey, '[1, 2]');
    expect(loadFormDraft(KEY)).toBeNull();

    sessionStorage.setItem(storageKey, 'null');
    expect(loadFormDraft(KEY)).toBeNull();
  });

  it('из записи берутся только строки: остальное (устаревшая схема) игнорируется', () => {
    sessionStorage.setItem(storageKey, '{"name":"Анна","age":30,"consent":true,"nested":{}}');

    expect(loadFormDraft(KEY)).toEqual({ name: 'Анна' });
  });

  it('очистка убирает запись и не падает, когда её нет', () => {
    clearFormDraft(KEY);
    saveFormDraft(KEY, { name: 'Анна' });
    clearFormDraft(KEY);

    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });

  it('хранилище недоступно (приватный режим) — без черновика и без исключений', () => {
    const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(loadFormDraft(KEY)).toBeNull();
    expect(() => saveFormDraft(KEY, { name: 'Анна' })).not.toThrow();
    expect(() => clearFormDraft(KEY)).not.toThrow();

    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('черновики разных форм не мешают друг другу', () => {
    saveFormDraft(KEY, { name: 'Анна' });
    saveFormDraft('callback', { name: 'Борис' });

    expect(loadFormDraft('callback')).toEqual({ name: 'Борис' });
    expect(loadFormDraft(KEY)).toEqual({ name: 'Анна' });
  });
});
