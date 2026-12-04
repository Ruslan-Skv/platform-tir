/** Загружает картинку; для снимков с телефона браузер сам разворачивает по EXIF (naturalWidth/Height — уже после разворота). */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Не удалось загрузить изображение: ${src}`));
    image.src = src;
  });
}

export interface LoadedBlobImage {
  image: HTMLImageElement;
  objectUrl: string;
}

/** Читает локальный файл (выбранное фото, тестовое фото) через object URL. */
export async function loadImageFromFile(file: File | Blob): Promise<LoadedBlobImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return { image: await loadImageElement(objectUrl), objectUrl };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}
