import { notFound } from 'next/navigation';

import { loadPublicCareers } from '@/features/careers/load-careers-config';
import { fetchCompanyProfile } from '@/shared/api/company';
import { fetchSitePublicModules } from '@/shared/api/site-public';
import { isModuleDisabled } from '@/shared/lib/instance-modules';
import { companyMention, fetchSiteTexts } from '@/shared/lib/seo';
import { CareersPageView } from '@/views/site/careers/CareersPageView';

export default async function CareersPage() {
  // Раздел выключен в «Настройки → Модули экземпляра» — страница не существует
  if (isModuleDisabled(await fetchSitePublicModules(), 'careers')) notFound();
  const [data, company] = await Promise.all([loadPublicCareers(), fetchCompanyProfile()]);
  return <CareersPageView data={data} resumeEmail={company?.email} />;
}

export async function generateMetadata() {
  if (isModuleDisabled(await fetchSitePublicModules(), 'careers')) {
    return { title: 'Страница не найдена' };
  }
  // Название компании и город — из профиля («Компания и бренд»)
  const { siteName, inCity } = await fetchSiteTexts();
  return {
    title: 'Вакансии',
    description: `Актуальные вакансии ${companyMention(siteName)}${inCity}. Присоединяйтесь к нашей команде.`,
  };
}
