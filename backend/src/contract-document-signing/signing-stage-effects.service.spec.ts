import { ContractDocumentSigningSessionStatus } from '@prisma/client';

import type { PrismaService } from '../database/prisma.service';
import type { ContractDocumentNumberingService } from '../contract-document-numbering/contract-document-numbering.service';
import type { SigningPackageMarkerService } from './signing-package-marker.service';
import { SigningStageEffectsService } from './signing-stage-effects.service';

type SessionRow = {
  id: string;
  packageId: string;
  status: ContractDocumentSigningSessionStatus;
  documents: unknown;
};

const SIGNED = ContractDocumentSigningSessionStatus.SIGNED;

function session(
  id: string,
  tabIds: Array<{ tabId: string; unsignedAttachment?: boolean }>,
  status: ContractDocumentSigningSessionStatus = SIGNED,
  packageId = 'pkg-1',
): SessionRow {
  return { id, packageId, status, documents: tabIds };
}

/** Prisma с in-memory сессиями: where применяется как в базе. */
function makeHarness(rows: SessionRow[]) {
  const findMany = jest
    .fn()
    .mockImplementation(async ({ where }: { where: { packageId: string; status?: unknown } }) =>
      rows
        .filter((row) => row.packageId === where.packageId)
        .filter((row) => {
          if (where.status === undefined) return true;
          const status = where.status as { in?: ContractDocumentSigningSessionStatus[] };
          return status.in ? status.in.includes(row.status) : row.status === where.status;
        }),
    );
  const updateMany = jest
    .fn()
    .mockImplementation(
      async ({
        where,
        data,
      }: {
        where: { id: { in: string[] }; status?: ContractDocumentSigningSessionStatus };
        data: { status: ContractDocumentSigningSessionStatus };
      }) => {
        let count = 0;
        for (const row of rows) {
          if (!where.id.in.includes(row.id)) continue;
          if (where.status !== undefined && row.status !== where.status) continue;
          row.status = data.status;
          count += 1;
        }
        return { count };
      },
    );
  const prisma = {
    contractDocumentSigningSession: { findMany, updateMany },
  } as unknown as PrismaService;
  const clearRemoteSigningMarker = jest.fn().mockResolvedValue(undefined);
  const service = new SigningStageEffectsService(
    prisma,
    {
      releaseHoldsForSession: jest.fn().mockResolvedValue(undefined),
    } as unknown as ContractDocumentNumberingService,
    { clearRemoteSigningMarker } as unknown as SigningPackageMarkerService,
    {} as never,
  );
  const statusOf = (id: string) => rows.find((row) => row.id === id)?.status;
  return { service, findMany, updateMany, clearRemoteSigningMarker, statusOf };
}

describe('SigningStageEffectsService.revokeSignedSessionsForStageTabs', () => {
  it('отзывает только подписанные сессии указанных этапных документов', async () => {
    const rows = [
      session('s-contract', [{ tabId: 'contract' }, { tabId: 'specification' }]),
      session('s-addendum1', [{ tabId: 'addendum1' }]),
      session('s-addendum3', [{ tabId: 'addendum3' }]),
      session('s-act-start', [{ tabId: 'actStart' }]),
      session('s-spec', [{ tabId: 'specification' }]),
      // Справочные вложения — не доказательство подписания, как в loadSignedStageTabIds.
      session('s-attachment', [{ tabId: 'addendum2', unsignedAttachment: true }]),
      // Активные ссылки — забота cancelActiveSessionsOnManualConclusion.
      session('s-pending', [{ tabId: 'contract' }], ContractDocumentSigningSessionStatus.PENDING),
      session('s-other-package', [{ tabId: 'contract' }], SIGNED, 'pkg-2'),
    ];
    const { service, statusOf, updateMany } = makeHarness(rows);

    await expect(
      service.revokeSignedSessionsForStageTabs('pkg-1', ['contract', 'addendum1']),
    ).resolves.toBe(2);

    expect(statusOf('s-contract')).toBe(ContractDocumentSigningSessionStatus.CANCELLED);
    expect(statusOf('s-addendum1')).toBe(ContractDocumentSigningSessionStatus.CANCELLED);
    for (const untouched of [
      's-addendum3',
      's-act-start',
      's-spec',
      's-attachment',
      's-pending',
      's-other-package',
    ]) {
      expect(statusOf(untouched)).not.toBe(ContractDocumentSigningSessionStatus.CANCELLED);
    }
    expect(statusOf('s-pending')).toBe(ContractDocumentSigningSessionStatus.PENDING);
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['s-contract', 's-addendum1'] },
        status: SIGNED,
      },
      data: { status: ContractDocumentSigningSessionStatus.CANCELLED },
    });
  });

  it('ничего не пишет, если подписанных сессий этих документов нет', async () => {
    const { service, updateMany } = makeHarness([session('s-act-start', [{ tabId: 'actStart' }])]);

    await expect(service.revokeSignedSessionsForStageTabs('pkg-1', ['contract'])).resolves.toBe(0);

    expect(updateMany).not.toHaveBeenCalled();
  });

  it('пустой список этапов — без запроса к базе', async () => {
    const { service, findMany, updateMany } = makeHarness([]);

    await expect(service.revokeSignedSessionsForStageTabs('pkg-1', [])).resolves.toBe(0);

    expect(findMany).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe('SigningStageEffectsService.cancelActiveSessionsOnManualConclusion', () => {
  it('отзывает активные ссылки и чистит маркер, но не трогает подписанные сессии', async () => {
    const { service, statusOf, clearRemoteSigningMarker } = makeHarness([
      session('s-pending', [{ tabId: 'contract' }], ContractDocumentSigningSessionStatus.PENDING),
      session('s-viewed', [{ tabId: 'addendum1' }], ContractDocumentSigningSessionStatus.VIEWED),
      session('s-signed', [{ tabId: 'contract' }]),
    ]);

    await expect(service.cancelActiveSessionsOnManualConclusion('pkg-1')).resolves.toBe(2);

    expect(statusOf('s-pending')).toBe(ContractDocumentSigningSessionStatus.CANCELLED);
    expect(statusOf('s-viewed')).toBe(ContractDocumentSigningSessionStatus.CANCELLED);
    expect(statusOf('s-signed')).toBe(SIGNED);
    expect(clearRemoteSigningMarker).toHaveBeenCalledWith('pkg-1');
  });
});
