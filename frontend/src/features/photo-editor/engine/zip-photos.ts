import JSZip from 'jszip';

export interface NamedBlob {
  name: string;
  blob: Blob;
}

/**
 * Архив серии — одним файлом. Без сжатия: изображения уже сжаты,
 * упаковка только замедлит скачивание.
 */
export async function zipEntries(files: readonly NamedBlob[]): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, file.blob, { compression: 'STORE' });
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

export async function zipBlobs(files: readonly NamedBlob[]): Promise<Blob> {
  // копия — архив отдаётся браузеру как файл с собственным буфером
  return new Blob([new Uint8Array(await zipEntries(files))], { type: 'application/zip' });
}
