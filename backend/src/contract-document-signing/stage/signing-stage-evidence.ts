import { ContractDocumentSigningSessionStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { isUnsignedSigningAttachment } from '../signing-session-documents';
import { isSigningStageTab } from './signing-stage';

/**
 * Этапные табы, подписанные заказчиком в одной сессии (справочные вложения не в счёт).
 * Общий критерий «что считается доказательством подписания» — для хронологии
 * и для отзыва сессий при отмене подписания.
 */
export function signedStageTabsOfSession(documents: unknown): string[] {
  const tabs: string[] = [];
  const list = Array.isArray(documents) ? (documents as unknown[]) : [];
  for (const doc of list) {
    const meta = doc as { tabId?: unknown; unsignedAttachment?: unknown } | null;
    if (!meta || typeof meta.tabId !== 'string') continue;
    const isUnsignedAttachment =
      meta.unsignedAttachment === true || isUnsignedSigningAttachment({ tabId: meta.tabId });
    if (!isSigningStageTab(meta.tabId) || isUnsignedAttachment) continue;
    tabs.push(meta.tabId);
  }
  return tabs;
}

/**
 * Этапные документы (договор, акты, Д/с) из уже подписанных (SIGNED) сессий ЭП пакета.
 *
 * Подписи заказчика живут в таблице сессий и переживают любые перезаписи formData
 * пакета (например, автосохранение редактора с устаревшей формой). Поэтому сессии —
 * самостоятельный источник истины о том, что уже подписано: по нему восстанавливается
 * хронология «сначала договор, затем акты и Д/с», даже если статус пакета или
 * contractConcludedAt в formData оказались затёрты.
 */
export async function loadSignedStageTabIds(
  prisma: PrismaService,
  packageId: string,
): Promise<Set<string>> {
  const sessions = await prisma.contractDocumentSigningSession.findMany({
    where: { packageId, status: ContractDocumentSigningSessionStatus.SIGNED },
    select: { documents: true },
  });
  const tabs = new Set<string>();
  for (const session of sessions) {
    for (const tab of signedStageTabsOfSession(session.documents)) tabs.add(tab);
  }
  return tabs;
}
