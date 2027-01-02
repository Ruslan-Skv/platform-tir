import { pickSigningPhotos } from './remoteSigningPhotos';

function photo(name: string, type = 'image/jpeg', size = 1024): File {
  const file = new File([new Uint8Array(1)], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('pickSigningPhotos', () => {
  it('принимает JPEG, PNG, WebP и ничего не сообщает', () => {
    const files = [
      photo('кухня.jpg'),
      photo('план.png', 'image/png'),
      photo('зал.webp', 'image/webp'),
    ];
    expect(pickSigningPhotos(files, 0)).toEqual({ accepted: files, error: null });
  });

  it('пустой mimetype — доверяем расширению; прочие форматы отклоняются с подсказкой про HEIC', () => {
    const ok = photo('без-типа.jpg', '');
    const heic = photo('IMG_0001.HEIC', 'image/heic');
    const pdf = photo('акт.pdf', 'application/pdf');
    const result = pickSigningPhotos([ok, heic, pdf], 0);
    expect(result.accepted).toEqual([ok]);
    expect(result.error).toContain('IMG_0001.HEIC: только JPEG, PNG или WebP');
    expect(result.error).toContain('акт.pdf');
    expect(result.error).toContain('HEIC');
  });

  it('крупнее 15 МБ — не добавляется', () => {
    const big = photo('огромный.jpg', 'image/jpeg', 15 * 1024 * 1024 + 1);
    const normal = photo('нормальный.jpg', 'image/jpeg', 15 * 1024 * 1024);
    const result = pickSigningPhotos([big, normal], 0);
    expect(result.accepted).toEqual([normal]);
    expect(result.error).toBe('огромный.jpg: больше 15 МБ');
  });

  it('лимит 12 с учётом уже добавленных; лишние не добавляются', () => {
    const batch = Array.from({ length: 12 }, (_, i) => photo(`${i}.jpg`));
    expect(pickSigningPhotos(batch, 0).accepted).toHaveLength(12);
    const more = pickSigningPhotos([photo('12.jpg'), photo('13.jpg')], 11);
    expect(more.accepted.map((f) => f.name)).toEqual(['12.jpg']);
    expect(more.error).toBe('к акту — не более 12 фотографий');
  });

  it('несколько проблем перечисляются через точку с запятой', () => {
    const result = pickSigningPhotos(
      [photo('a.pdf', 'application/pdf'), photo('b.mov', 'video/quicktime')],
      12
    );
    expect(result.accepted).toEqual([]);
    expect(result.error).toBe(
      'a.pdf: только JPEG, PNG или WebP (HEIC с iPhone сохраните как JPEG); b.mov: только JPEG, PNG или WebP (HEIC с iPhone сохраните как JPEG)'
    );
  });
});
