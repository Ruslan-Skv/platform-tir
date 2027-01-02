/** Контакты компании для готового блока — из профиля («Настройки → Компания и бренд»). */
export interface ContactInfoCompany {
  /** Домен без протокола */
  domain: string;
  email: string;
}

/**
 * Готовый блок «Вопросы и жалобы» — абзацы обычным текстом договора.
 * Сайт и почта — из профиля компании; незаполненные поля в текст не попадают.
 */
export function buildContactInfoBlockText(company: ContactInfoCompany): string {
  const domain = company.domain.trim();
  const email = company.email.trim();
  return (
    'Если у Вас возникли вопросы или жалобы при выполнении договора, вы можете отправить информацию об этом ' +
    `через форму «Письмо директору»${domain ? ` на сайте ${domain}` : ''}` +
    `${email ? ` или отправить информацию на почту ${email}` : ''}`
  );
}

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
