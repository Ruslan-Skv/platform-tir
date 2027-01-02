import { notFound } from 'next/navigation';

import { loadPublicMission } from '@/features/mission/load-mission-config';
import { fetchSitePublicModules } from '@/shared/api/site-public';
import { isModuleDisabled } from '@/shared/lib/instance-modules';
import { companyMention, fetchSiteTexts } from '@/shared/lib/seo';
import { MissionPageView } from '@/views/site/mission/MissionPageView';

export default async function MissionPage() {
  // Раздел выключен в «Настройки → Модули экземпляра» — страница не существует
  if (isModuleDisabled(await fetchSitePublicModules(), 'mission')) notFound();
  const page = await loadPublicMission();
  if (!page) {
    notFound();
  }

  return <MissionPageView page={page} />;
}

export async function generateMetadata() {
  if (isModuleDisabled(await fetchSitePublicModules(), 'mission')) {
    return { title: 'Страница не найдена' };
  }
  const [page, texts] = await Promise.all([loadPublicMission(), fetchSiteTexts()]);
  const title = page?.pageTitle ?? 'Миссия компании';

  return {
    title,
    description:
      page?.introText?.slice(0, 160) ??
      page?.content?.slice(0, 160) ??
      // Название компании и город — из профиля («Компания и бренд»)
      `Миссия ${companyMention(texts.siteName)}${texts.inCity}.`,
  };
}
