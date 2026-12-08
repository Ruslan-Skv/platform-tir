/**
 * Отпечаток документа: JSON без зависимости от порядка ключей.
 *
 * Слой, созданный в редакторе, и тот же слой, приведённый к норме после сервера, отличаются
 * только порядком ключей — обычный JSON.stringify считает их разными документами,
 * и только что сохранённый шаблон выглядит изменённым.
 */
export function documentFingerprint(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(documentFingerprint).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${documentFingerprint(record[key])}`)
    .join(',')}}`;
}
