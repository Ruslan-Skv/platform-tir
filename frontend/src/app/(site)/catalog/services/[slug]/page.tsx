export {
  default,
  generateServiceCategoryMetadata as generateMetadata,
} from '@/views/services/routes/service-category-page-route';

// Title и description категории задаются в админке — берём их с бэкенда на каждый запрос,
// чтобы правки SEO не ждали revalidate-окна, а сбой бэкенда не кэшировал запасной title.
export const dynamic = 'force-dynamic';
