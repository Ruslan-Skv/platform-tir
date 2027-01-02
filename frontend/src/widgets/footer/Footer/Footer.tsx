'use client';

import React, { useEffect, useState } from 'react';

import { getSellerLegal } from '@/shared/api/seller-legal';
import { getSiteDisclaimer } from '@/shared/api/site-disclaimer';
import { apiFetch } from '@/shared/lib/api-fetch';
import { useCompanyProfile } from '@/shared/lib/contexts/SitePublicConfigContext';
import type { SellerLegalInfo } from '@/shared/lib/legal/seller-legal';
import type { SiteDisclaimerInfo } from '@/shared/lib/legal/site-disclaimer';
import type { CompanyProfile } from '@/shared/types/company-profile';

import styles from './Footer.module.css';
import { FooterBottom } from './FooterBottom';
import { FooterSections } from './FooterSections';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface FooterLink {
  id: string;
  name: string;
  href: string;
  sortOrder: number;
}

interface FooterSectionData {
  id: string;
  title: string;
  links: FooterLink[];
  sortOrder: number;
}

interface FooterBlock {
  workingHours: { weekdays: string; saturday: string; sunday: string };
  phone: string;
  email: string;
  developer: string;
  copyrightCompanyName: string;
  socialLinks: {
    vk: { name: string; href: string; icon: string; ariaLabel: string };
  };
}

interface FooterData {
  block: FooterBlock;
  sections: FooterSectionData[];
}

/** Ссылки подвала, пока блок из админки не загрузился, — те же, что были до переноса в админку. */
const FALLBACK_SECTIONS: FooterSectionData[] = [
  {
    id: '',
    title: 'О нас',
    sortOrder: 0,
    links: [
      { id: '1', name: 'Контакты', href: '/contacts', sortOrder: 0 },
      { id: '2', name: 'Наши работы', href: '/portfolio', sortOrder: 1 },
      { id: '3', name: 'Вакансии', href: '/careers', sortOrder: 2 },
      { id: '11', name: 'Реквизиты', href: '/legal', sortOrder: 3 },
      { id: '12', name: 'Публичная оферта', href: '/offer', sortOrder: 4 },
    ],
  },
  {
    id: '',
    title: 'Каталог',
    sortOrder: 1,
    links: [
      { id: '4', name: 'Ремонт квартир', href: '/repair', sortOrder: 0 },
      { id: '5', name: 'Двери', href: '/doors', sortOrder: 1 },
      { id: '6', name: 'Окна', href: '/windows', sortOrder: 2 },
      { id: '7', name: 'Потолки', href: '/ceilings', sortOrder: 3 },
      { id: '8', name: 'Жалюзи', href: '/blinds', sortOrder: 4 },
      { id: '9', name: 'Мебель', href: '/furniture', sortOrder: 5 },
      { id: '10', name: 'Акции', href: '/sales', sortOrder: 6 },
    ],
  },
];

/** Подвал, пока блок из админки не загрузился: контакты и название — из профиля компании. */
function buildFallbackFooter(company: CompanyProfile): FooterData {
  return {
    block: {
      workingHours: { weekdays: '', saturday: '', sunday: '' },
      phone: company.phone,
      email: company.email,
      developer: '',
      copyrightCompanyName: company.name,
      socialLinks: {
        vk: {
          name: 'ВКонтакте',
          href: '',
          icon: '/images/icons-vk.png',
          ariaLabel: 'ВКонтакте',
        },
      },
    },
    sections: FALLBACK_SECTIONS,
  };
}

export const Footer: React.FC = () => {
  const [data, setData] = useState<FooterData | null>(null);
  const [sellerLegal, setSellerLegal] = useState<SellerLegalInfo | null>(null);
  const [siteDisclaimer, setSiteDisclaimer] = useState<SiteDisclaimerInfo | null>(null);
  const company = useCompanyProfile();

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      try {
        const [footerRes, sellerLegalData, siteDisclaimerData] = await Promise.all([
          apiFetch(`${API_URL}/home/footer`),
          getSellerLegal().catch(() => null),
          getSiteDisclaimer().catch(() => null),
        ]);
        // Не удалось прочитать блок подвала — останется запасной из профиля компании
        if (!cancelled && footerRes.ok) {
          const d = await footerRes.json();
          setData(d);
        }
        if (!cancelled) {
          setSellerLegal(sellerLegalData);
          setSiteDisclaimer(siteDisclaimerData);
        }
      } catch {
        if (!cancelled) {
          setSellerLegal(null);
          setSiteDisclaimer(null);
        }
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  const footerData = data ?? buildFallbackFooter(company);
  const uniqueSections = footerData.sections.filter(
    (section, index, arr) => arr.findIndex((s) => s.title === section.title) === index
  );

  return (
    <footer className={styles.footer}>
      <FooterSections
        sections={uniqueSections}
        companyInfo={{
          workingHours: footerData.block.workingHours,
          phone: footerData.block.phone,
          email: footerData.block.email,
          developer: footerData.block.developer,
        }}
        socialLinks={footerData.block.socialLinks}
      />
      <FooterBottom
        copyrightCompanyName={footerData.block.copyrightCompanyName}
        developer={footerData.block.developer}
        email={footerData.block.email}
        sellerLegal={sellerLegal}
        siteDisclaimer={siteDisclaimer}
      />
    </footer>
  );
};
