export {
  default,
  generateBlogPostMetadata as generateMetadata,
} from '@/views/blog/routes/blog-post-page-route';

// SEO-метаданные статьи (seoTitle, seoDescription из админки) берём с бэкенда на каждый запрос.
// С кэшированием страницы сбой бэкенда закэшировал бы title «Запись не найдена» на живой статье,
// а правки SEO откладывались бы на revalidate-окно.
export const dynamic = 'force-dynamic';
