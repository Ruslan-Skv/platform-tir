import { INSTALLER_GRADE_OVERRIDES_KEY } from '../../installer-settlements/installer-grade-resolver';

/**
 * Разряд мастеров, установленный для договора (installerGradeOverrides), меняет только
 * супер-админ: не супер-админу в приходящей форме подменяем его сохранёнными значениями
 * (как было до правки), остальное в форме не трогаем.
 */
export function restoreInstallerGradeOverrides(
  incomingForm: unknown,
  storedForm: unknown,
): unknown {
  if (!incomingForm || typeof incomingForm !== 'object' || Array.isArray(incomingForm)) {
    return incomingForm;
  }
  const next = { ...(incomingForm as Record<string, unknown>) };
  const stored =
    storedForm && typeof storedForm === 'object' && !Array.isArray(storedForm)
      ? (storedForm as Record<string, unknown>)[INSTALLER_GRADE_OVERRIDES_KEY]
      : undefined;
  if (stored && typeof stored === 'object') next[INSTALLER_GRADE_OVERRIDES_KEY] = stored;
  else delete next[INSTALLER_GRADE_OVERRIDES_KEY];
  return next;
}
