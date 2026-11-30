/** Готовый блок «Вопросы и жалобы» — абзацы обычным текстом договора. */

export const DEFAULT_CONTACT_INFO_BLOCK_TEXT =
  'Если у Вас возникли вопросы или жалобы при выполнении договора, вы можете отправить информацию об этом через форму «Письмо директору» на сайте 601270.ru или отправить информацию на почту skvirya@mail.ru';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** HTML блока: каждая непустая строка текста становится отдельным абзацем <p>. */
export function buildContactInfoBlockHtml(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return '';
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('\n');
}
