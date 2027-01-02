import type { Metadata } from 'next';

import { InstanceModulesPageView } from '@/views/admin/Settings/modules';

export const metadata: Metadata = {
  title: 'Модули экземпляра',
  robots: { index: false, follow: false },
};

export default function AdminInstanceModulesPage() {
  return <InstanceModulesPageView />;
}
