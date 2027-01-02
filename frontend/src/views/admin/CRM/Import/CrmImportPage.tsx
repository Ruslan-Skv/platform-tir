'use client';

import { CrmImportPageView } from './CrmImportPageView';
import { useCrmImportPage } from './hooks/useCrmImportPage';

export function CrmImportPage() {
  const model = useCrmImportPage();
  return <CrmImportPageView model={model} />;
}
