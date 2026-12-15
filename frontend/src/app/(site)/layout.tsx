import { YandexMetrika } from '@/features/yandex-metrika';
import { fetchMobileNavLayout } from '@/shared/api/mobile-nav';
import { fetchNavigation } from '@/shared/api/navigation';
import { CartProvider } from '@/shared/lib/contexts/CartContext';
import { MobileNavProvider } from '@/shared/lib/contexts/MobileNavContext';
import { NavigationProvider } from '@/shared/lib/contexts/NavigationContext';
import { WishlistProvider } from '@/shared/lib/contexts/WishlistContext';
import { QueryProvider } from '@/shared/lib/react-query/QueryProvider';
import { getServerApiBaseUrl } from '@/shared/lib/server-api-base-url';
import { CartAuthRequiredModalHost } from '@/shared/ui/CartAuthRequiredModal';
import { CompareLimitToastHost } from '@/shared/ui/CompareLimitToast';
import { SiteLayout } from '@/widgets/site-layout';

export default async function SiteRootLayout({ children }: { children: React.ReactNode }) {
  const apiBaseUrl = getServerApiBaseUrl();
  const [initialNavigation, initialMobileNav] = await Promise.all([
    fetchNavigation(apiBaseUrl),
    fetchMobileNavLayout(apiBaseUrl),
  ]);

  return (
    <>
      {/* Счётчик Метрики — только публичная часть: админка живёт вне этого layout'а */}
      <YandexMetrika />
      <QueryProvider>
        <MobileNavProvider initialLayout={initialMobileNav}>
          <NavigationProvider initialItems={initialNavigation}>
            <CartProvider>
              <CartAuthRequiredModalHost />
              <CompareLimitToastHost />
              <WishlistProvider>
                <SiteLayout>{children}</SiteLayout>
              </WishlistProvider>
            </CartProvider>
          </NavigationProvider>
        </MobileNavProvider>
      </QueryProvider>
    </>
  );
}
