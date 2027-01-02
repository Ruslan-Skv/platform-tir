import type { Metadata } from 'next';

import { InstanceSetupPageView } from '@/views/admin/Settings/company/setup';

export const metadata: Metadata = {
  title: 'Первичная настройка',
  robots: { index: false, follow: false },
};

export default function AdminInstanceSetupPage() {
  return <InstanceSetupPageView />;
}
