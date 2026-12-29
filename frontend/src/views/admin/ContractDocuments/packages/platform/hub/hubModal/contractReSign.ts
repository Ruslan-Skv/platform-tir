import type { ContractDocumentPackageStatus } from '@/shared/api/admin-contract-document-packages';

/**
 * Повторное подписание — только супер-админу и только после отмены подписания: договор
 * «В работе», а в журнале версий сохранилось состояние «Подписан». Без отмены кнопки нет —
 * задним числом подписать произвольный договор нельзя.
 */
export function canReSignContract(params: {
  isSuperAdmin: boolean;
  status: ContractDocumentPackageStatus;
  hasConcludedVersion: boolean;
}): boolean {
  return params.isSuperAdmin && params.status === 'IN_PROGRESS' && params.hasConcludedVersion;
}

/** Текст подтверждения: что вернётся из снимка подписанного состояния, а что останется как есть. */
export function contractReSignConfirmMessage(contractDate: string): string {
  const date = contractDate.trim();
  return (
    `Договор снова станет «Подписан» с прежней датой заключения${date ? ` (${date})` : ''}, ` +
    'прежними суммами и подписанными Д/с. Правки, внесённые после отмены подписания, сохранятся. ' +
    'Подписи ЭП, отозванные при отмене, не восстанавливаются.'
  );
}
