/** Кадр в PNG: единственный формат, в котором окно под фото остаётся прозрачным. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Не удалось получить изображение из canvas'));
    }, 'image/png');
  });
}
