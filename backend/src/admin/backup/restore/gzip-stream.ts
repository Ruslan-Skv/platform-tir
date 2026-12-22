import { Readable } from 'stream';
import { createGunzip } from 'zlib';

/**
 * Разборка gzip-архива на лету, без распакованного файла на диске.
 * Ошибка чтения источника обрывает поток, а не оставляет его в ожидании данных.
 */
export function gunzipStream(source: Readable): Readable {
  const unzip = createGunzip();
  source.once('error', (error) => unzip.destroy(error));
  return source.pipe(unzip);
}
