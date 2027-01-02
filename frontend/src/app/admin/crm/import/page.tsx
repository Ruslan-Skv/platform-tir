import type { Metadata } from 'next';

import { CrmImportPage } from '@/views/admin/CRM/Import';

export const metadata: Metadata = {
  title: 'Импорт из Excel',
  robots: { index: false, follow: false },
};

export default function AdminCrmImportPage() {
  return <CrmImportPage />;
}
