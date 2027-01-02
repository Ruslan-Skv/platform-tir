import { loadPublicContacts } from '@/features/contacts/load-contacts-config';
import { fetchCompanyProfile } from '@/shared/api/company';
import { companyMention, fetchSiteTexts } from '@/shared/lib/seo';
import { ContactsPageView } from '@/views/site/contacts/ContactsPageView';

export default async function ContactsPage() {
  const [data, company] = await Promise.all([loadPublicContacts(), fetchCompanyProfile()]);
  return (
    <ContactsPageView data={data} companyPhone={company?.phone} companyEmail={company?.email} />
  );
}

export async function generateMetadata() {
  // Название компании и город — из профиля («Компания и бренд»)
  const { siteName, inCity } = await fetchSiteTexts();
  return {
    title: 'Контакты',
    description: `Адреса салонов, телефоны и контакты менеджеров ${companyMention(siteName)}${inCity}.`,
  };
}
