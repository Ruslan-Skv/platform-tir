import {
  type ContractDocumentPackageDiagnosticExport,
  getContractDocumentPackageDiagnosticExport,
} from '@/shared/api/admin-contract-document-packages';

function downloadPackageDiagnosticFile(
  payload: ContractDocumentPackageDiagnosticExport,
  contractLabel: string
) {
  const safeTitle =
    contractLabel
      .trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .slice(0, 60) || 'договор';
  const day = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `договор-${safeTitle}-диагностика-${day}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Выгрузка диагностики договора в JSON (только для супер-админа). */
export async function exportPackageDiagnosticJson(
  packageId: string,
  contractLabel: string
): Promise<void> {
  const payload = await getContractDocumentPackageDiagnosticExport(packageId);
  downloadPackageDiagnosticFile(payload, contractLabel);
}
