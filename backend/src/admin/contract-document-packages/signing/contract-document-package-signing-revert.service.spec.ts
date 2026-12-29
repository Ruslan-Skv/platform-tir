import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../../database/prisma.service';
import { ContractDocumentSigningService } from '../../../contract-document-signing/contract-document-signing.service';
import { SigningPackageMarkerService } from '../../../contract-document-signing/signing-package-marker.service';
import { SigningStageEffectsService } from '../../../contract-document-signing/signing-stage-effects.service';
import { loadSignedStageTabIds } from '../../../contract-document-signing/stage/signing-stage-evidence';
import { validateSigningStageCreation } from '../../../contract-document-signing/stage/signing-stage';
import type { ContractDocumentPackageCrudService } from '../contract-document-package-crud.service';
import { ContractDocumentPackageSigningRevertService } from './contract-document-package-signing-revert.service';

const PACKAGE_ID = 'pkg-signed-by-ep';
const SIGNED_AT = '2026-11-30T10:50:00.000Z';

type Pkg = {
  id: string;
  kind: string;
  title: null;
  status: string;
  formData: Record<string, unknown>;
};

type SessionRow = {
  id: string;
  packageId: string;
  status: string;
  documents: Array<{ tabId: string; label: string }>;
  signedAt: Date | null;
  signedName: string | null;
  signedPackageUrl: string | null;
  createdAt: Date;
  expiresAt: Date;
};

function signedSession(id: string, tabId: string): SessionRow {
  return {
    id,
    packageId: PACKAGE_ID,
    status: 'SIGNED',
    documents: [{ tabId, label: tabId }],
    signedAt: new Date(SIGNED_AT),
    signedName: 'Иванов И.И.',
    signedPackageUrl: `/uploads/${id}.pdf`,
    createdAt: new Date(SIGNED_AT),
    expiresAt: new Date('2026-12-07T00:00:00.000Z'),
  };
}

/** Договор, подписанный по ЭП: Д/с №1 тоже подписан по ЭП, Д/с №2 — вручную. */
function concludedPackage(): Pkg {
  return {
    id: PACKAGE_ID,
    kind: 'CEILINGS',
    title: null,
    status: 'CONTRACT_CONCLUDED',
    formData: {
      contractConcludedAt: SIGNED_AT,
      contractPaidAt: '',
      addendumSlots: [
        { status: 'SIGNED', signedAt: SIGNED_AT, paidAt: '', notes: 'д/с 1' },
        { status: 'SIGNED', signedAt: SIGNED_AT, paidAt: '', notes: 'д/с 2' },
        { status: 'OPEN' },
        { status: 'OPEN' },
        { status: 'OPEN' },
      ],
      _remoteSigning: { sessionId: 's-contract', status: 'SIGNED', signedAt: SIGNED_AT },
    },
  };
}

/**
 * Сервис отмены на реальных сервисах ЭП (фасад, эффекты, маркер) и in-memory Prisma:
 * where применяется как в базе.
 */
function makeHarness(sessions: SessionRow[] = [signedSession('s-contract', 'contract')]) {
  const pkg = concludedPackage();
  const packageUpdate = jest.fn().mockImplementation(async ({ data }: { data: unknown }) => {
    Object.assign(pkg, data);
    return { ...pkg };
  });
  const sessionFindMany = jest
    .fn()
    .mockImplementation(async ({ where }: { where: { packageId: string; status?: unknown } }) =>
      sessions
        .filter((row) => row.packageId === where.packageId)
        .filter((row) => {
          if (where.status === undefined) return true;
          const status = where.status as { in?: string[] };
          return status.in ? status.in.includes(row.status) : row.status === where.status;
        })
        .map((row) => ({ ...row })),
    );
  const sessionUpdateMany = jest
    .fn()
    .mockImplementation(
      async ({
        where,
        data,
      }: {
        where: { id: { in: string[] }; status?: string };
        data: { status: string };
      }) => {
        let count = 0;
        for (const row of sessions) {
          if (!where.id.in.includes(row.id)) continue;
          if (where.status !== undefined && row.status !== where.status) continue;
          row.status = data.status;
          count += 1;
        }
        return { count };
      },
    );
  const prisma = {
    contractDocumentPackage: {
      findUnique: jest
        .fn()
        .mockImplementation(async ({ where }: { where: { id: string } }) =>
          pkg.id === where.id ? { ...pkg } : null,
        ),
      update: packageUpdate,
    },
    contractDocumentSigningSession: { findMany: sessionFindMany, updateMany: sessionUpdateMany },
  } as unknown as PrismaService;
  const numbering = {
    syncNumberAssignmentsForPackage: jest.fn().mockResolvedValue(undefined),
    releaseHoldsForSession: jest.fn().mockResolvedValue(undefined),
  };
  const crud = {
    findOne: jest.fn().mockImplementation(async () => ({ ...pkg })),
    appendPackageVersion: jest.fn().mockResolvedValue(undefined),
  };
  const stageEffects = new SigningStageEffectsService(
    prisma,
    numbering as never,
    new SigningPackageMarkerService(prisma, numbering as never, {} as never),
    {} as never,
  );
  const signingSessions = new ContractDocumentSigningService(
    prisma,
    {} as never,
    {} as never,
    numbering as never,
    new SigningPackageMarkerService(prisma, numbering as never, {} as never),
    {} as never,
    stageEffects,
  );
  const service = new ContractDocumentPackageSigningRevertService(
    prisma,
    crud as unknown as ContractDocumentPackageCrudService,
    numbering as never,
    signingSessions,
    {
      refreshProjectsSnapshotFromPackage: jest.fn().mockResolvedValue(undefined),
      syncProjectStatusFromPackage: jest.fn().mockResolvedValue(undefined),
    } as never,
    { syncPackageSafe: jest.fn().mockResolvedValue(undefined) } as never,
  );
  const statusOf = (id: string) => sessions.find((row) => row.id === id)?.status;
  return { pkg, prisma, service, crud, packageUpdate, sessionUpdateMany, statusOf };
}

type Harness = ReturnType<typeof makeHarness>;

/** Текст ошибки повторной отправки этапного документа на ЭП либо null, если отправка разрешена. */
async function signingProblem(
  harness: Harness,
  stage: 'CONTRACT' | 'ADDENDUM',
  stageTab: string,
): Promise<string | null> {
  try {
    validateSigningStageCreation({
      stage,
      stageTabs: [stageTab],
      kind: ContractDocumentPackageKind.CEILINGS,
      status: harness.pkg.status as ContractDocumentPackageStatus,
      formData: harness.pkg.formData,
      signedStageTabs: await loadSignedStageTabIds(harness.prisma, PACKAGE_ID),
    });
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

describe('ContractDocumentPackageSigningRevertService.revertSigning', () => {
  it('после отмены подписания договор, подписанный по ЭП, можно снова отправить на ЭП', async () => {
    const harness = makeHarness([
      signedSession('s-contract', 'contract'),
      signedSession('s-addendum1', 'addendum1'),
      signedSession('s-act-start', 'actStart'),
      signedSession('s-specification', 'specification'),
    ]);
    // Исходное состояние: договор подписан по ЭП, повторная отправка закрыта.
    await expect(signingProblem(harness, 'CONTRACT', 'contract')).resolves.toMatch(/уже подписан/);

    await harness.service.revertSigning(PACKAGE_ID, 'admin-1');

    // Пакет возвращён в работу.
    expect(harness.pkg.status).toBe(ContractDocumentPackageStatus.IN_PROGRESS);
    expect(harness.pkg.formData.contractConcludedAt).toBe('');
    expect(harness.pkg.formData.contractPaidAt).toBe('');
    expect('_remoteSigning' in harness.pkg.formData).toBe(false);
    // Подписи ЭП договора и сброшенных Д/с отозваны; история подписи осталась в сессии.
    expect(harness.statusOf('s-contract')).toBe('CANCELLED');
    expect(harness.statusOf('s-addendum1')).toBe('CANCELLED');
    expect(harness.sessionUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ['s-contract', 's-addendum1'] }, status: 'SIGNED' },
      data: { status: 'CANCELLED' },
    });
    // Акты и прочие документы отмена подписания договора не затрагивает.
    expect(harness.statusOf('s-act-start')).toBe('SIGNED');
    expect(harness.statusOf('s-specification')).toBe('SIGNED');
    expect(harness.sessionUpdateMany).toHaveBeenCalledTimes(1);
    // Повторная отправка договора по ЭП снова доступна. Д/с до подписания договора
    // блокирует обычная хронология, а не устаревшая подпись ЭП.
    await expect(signingProblem(harness, 'CONTRACT', 'contract')).resolves.toBeNull();
    await expect(signingProblem(harness, 'ADDENDUM', 'addendum1')).resolves.toMatch(
      /Сначала подпишите договор/,
    );
  });

  it('ручное подписание: отмена работает и без сессий ЭП', async () => {
    const harness = makeHarness([]);
    harness.pkg.formData._remoteSigning = { sessionId: 'old', status: 'PENDING' };

    await harness.service.revertSigning(PACKAGE_ID, 'admin-1');

    expect(harness.pkg.status).toBe(ContractDocumentPackageStatus.IN_PROGRESS);
    expect('_remoteSigning' in harness.pkg.formData).toBe(false);
    expect(harness.sessionUpdateMany).not.toHaveBeenCalled();
  });

  it('в журнал версий попадает снимок «как было подписано» — до состояния после отмены', async () => {
    const harness = makeHarness([]);

    await harness.service.revertSigning(PACKAGE_ID, 'admin-1');

    const snapshots = harness.crud.appendPackageVersion.mock.calls.map(([id, snapshot]) => ({
      id,
      status: snapshot.status,
      concludedAt: (snapshot.formData as Record<string, unknown>).contractConcludedAt,
    }));
    expect(snapshots).toEqual([
      { id: PACKAGE_ID, status: 'CONTRACT_CONCLUDED', concludedAt: SIGNED_AT },
      { id: PACKAGE_ID, status: 'IN_PROGRESS', concludedAt: '' },
    ]);
  });

  it('ошибка отзыва подписи ЭП отменяет отмену подписания — пакет остаётся подписанным', async () => {
    const harness = makeHarness();
    harness.sessionUpdateMany.mockRejectedValueOnce(new Error('connection lost'));
    const formDataBefore = JSON.stringify(harness.pkg.formData);

    await expect(harness.service.revertSigning(PACKAGE_ID, 'admin-1')).rejects.toThrow(
      'Не удалось отозвать подпись ЭП',
    );

    expect(harness.pkg.status).toBe('CONTRACT_CONCLUDED');
    expect(JSON.stringify(harness.pkg.formData)).toBe(formDataBefore);
    expect(harness.packageUpdate).not.toHaveBeenCalled();
    expect(harness.statusOf('s-contract')).toBe('SIGNED');
  });
});

describe('ContractDocumentPackageSigningRevertService.revertAddendumSigning', () => {
  it('отзывает только сессию ЭП этого Д/с и открывает его повторную отправку', async () => {
    const harness = makeHarness([
      signedSession('s-contract', 'contract'),
      signedSession('s-addendum1', 'addendum1'),
      signedSession('s-addendum2', 'addendum2'),
    ]);
    await expect(signingProblem(harness, 'ADDENDUM', 'addendum1')).resolves.toMatch(
      /уже отмечено подписанным/,
    );

    await harness.service.revertAddendumSigning(PACKAGE_ID, 1, 'admin-1');

    const slots = harness.pkg.formData.addendumSlots as Array<Record<string, unknown>>;
    expect(slots[0]).toMatchObject({ status: 'OPEN', signedAt: '', notes: 'д/с 1' });
    expect(harness.statusOf('s-addendum1')).toBe('CANCELLED');
    expect(harness.statusOf('s-contract')).toBe('SIGNED');
    expect(harness.statusOf('s-addendum2')).toBe('SIGNED');
    // Д/с №1 можно отправить снова; договор и Д/с №2 остаются подписанными.
    await expect(signingProblem(harness, 'ADDENDUM', 'addendum1')).resolves.toBeNull();
    await expect(signingProblem(harness, 'ADDENDUM', 'addendum2')).resolves.toMatch(
      /уже отмечено подписанным/,
    );
    await expect(signingProblem(harness, 'CONTRACT', 'contract')).resolves.toMatch(/уже подписан/);
  });

  it('ручное подписание Д/с: слот открывается и без сессий ЭП', async () => {
    const harness = makeHarness();

    await harness.service.revertAddendumSigning(PACKAGE_ID, 1, 'admin-1');

    const slots = harness.pkg.formData.addendumSlots as Array<Record<string, unknown>>;
    expect(slots[0]).toMatchObject({ status: 'OPEN', signedAt: '' });
    expect(harness.sessionUpdateMany).not.toHaveBeenCalled();
  });

  it('ошибка отзыва подписи ЭП отменяет отмену — Д/с остаётся подписанным', async () => {
    const harness = makeHarness([signedSession('s-addendum1', 'addendum1')]);
    harness.sessionUpdateMany.mockRejectedValueOnce(new Error('connection lost'));

    await expect(harness.service.revertAddendumSigning(PACKAGE_ID, 1, 'admin-1')).rejects.toThrow(
      'Не удалось отозвать подпись ЭП',
    );

    const slots = harness.pkg.formData.addendumSlots as Array<Record<string, unknown>>;
    expect(slots[0]).toMatchObject({ status: 'SIGNED' });
    expect(harness.packageUpdate).not.toHaveBeenCalled();
  });
});
