import type { PrismaService } from '../../database/prisma.service';
import { loadSignedStageTabIds, signedStageTabsOfSession } from './signing-stage-evidence';

describe('signedStageTabsOfSession', () => {
  it('возвращает только этапные табы сессии', () => {
    expect(
      signedStageTabsOfSession([
        { tabId: 'contract', label: 'Договор' },
        { tabId: 'specification', label: 'Спецификация' },
        { tabId: 'executorRequisites', label: 'Карточка с реквизитами (PDF)' },
        { tabId: 'estimate', label: 'Смета', unsignedAttachment: true },
        { label: 'Без таба' },
        null,
        'мусор',
      ]),
    ).toEqual(['contract']);
  });

  it('не-массив обрабатывается как пустой список', () => {
    expect(signedStageTabsOfSession(null)).toEqual([]);
    expect(signedStageTabsOfSession(undefined)).toEqual([]);
    expect(signedStageTabsOfSession({ tabId: 'contract' })).toEqual([]);
  });
});

describe('loadSignedStageTabIds', () => {
  it('собирает этапные табы из подписанных (SIGNED) сессий пакета', async () => {
    const findMany = jest
      .fn()
      .mockResolvedValue([
        { documents: [{ tabId: 'contract' }, { tabId: 'executorRequisites' }] },
        { documents: [{ tabId: 'addendum1' }] },
        { documents: [{ tabId: 'specification' }] },
      ]);
    const prisma = { contractDocumentSigningSession: { findMany } } as unknown as PrismaService;

    const tabs = await loadSignedStageTabIds(prisma, 'pkg-1');

    expect([...tabs].sort()).toEqual(['addendum1', 'contract']);
    expect(findMany).toHaveBeenCalledWith({
      where: { packageId: 'pkg-1', status: 'SIGNED' },
      select: { documents: true },
    });
  });
});
