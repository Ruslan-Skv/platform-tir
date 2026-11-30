/** Русская плюрализация для подписи «N товар / товара / товаров». */
export function pluralizeProducts(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'товар';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'товара';
  return 'товаров';
}

export function formatProductsCount(n: number): string {
  return `${n} ${pluralizeProducts(n)}`;
}
