/**
 * Буквенная клавиша сверяется с физической кнопкой, а не с символом: раскладка клавиатуры
 * не должна влиять на сочетания — на русской раскладке клавиша S даёт «ы», а Ctrl+S должно сохранять.
 */
export function isLetterKey(event: Pick<KeyboardEvent, 'code' | 'key'>, letter: string): boolean {
  // code пуст у редких виртуальных клавиатур — для них остаётся сравнение с символом
  return (
    event.code === `Key${letter.toUpperCase()}` ||
    (event.code === '' && event.key.toLowerCase() === letter.toLowerCase())
  );
}
