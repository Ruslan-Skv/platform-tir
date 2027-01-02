import type { MetadataRoute } from 'next';

import { buildRootManifest } from '@/shared/lib/seo';

/** Манифест PWA: название и иконки берутся из профиля компании. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return buildRootManifest();
}
