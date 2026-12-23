import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../../database/prisma.service';
import { ContractDocumentPackageCrudService } from '../contract-document-package-crud.service';
import { ContractDocumentPackageActReplacementService } from './contract-document-package-act-replacement.service';

const PACKAGE_ID = 'pkg-wrong-act';
const UPDATED_AT = new Date('2026-12-20T10:00:00.000Z');
const RIGHT_PHOTO = '/uploads/contract-document-packages/work-start-acts/right.jpg';

/** Договор «Ремонт»: оба акта прикреплены вручную неверными файлами. */
function attachedActsForm(): Record<string, unknown> {
  return {
    contractConcludedAt: '2026-11-01T10:00:00.000Z',
    repairWorkStartActSignedAt: '2026-11-10',
    repairWorkStartActPhotoUrl: '/uploads/contract-document-packages/work-start-acts/wrong.jpg',
    repairContractCloseActSignedAt: '2026-12-01',
    repairContractCloseActPhotoUrl:
      '/uploads/contract-document-packages/contract-close-acts/wrong.jpg',
    repairContractClosed: true,
    _remoteSigning: { sessionId: 's-contract', status: 'SIGNED' },
  };
}

type SessionRow = { id: string; packageId: string; status: string; documents: unknown };

function signedSession(id: string, tabId: string): SessionRow {
  return { id, packageId: PACKAGE_ID, status: 'SIGNED', documents: [{ tabId, label: tabId }] };
}

/**
 * Сервис на in-memory Prisma: where применяется как в базе, crud заменён заглушкой —
 * проверки проходят на реальном чтении пакета и сессий ЭП.
 */
function makeHarness(
  input: {
    kind?: string;
    formData?: Record<string, unknown>;
    grants?: unknown;
    sessions?: SessionRow[];
  } = {},
) {
  const pkg = {
    id: PACKAGE_ID,
    kind: input.kind ?? 'REPAIR',
    title: null,
    status: 'CONTRACT_CONCLUDED',
    formData: input.formData ?? attachedActsForm(),
    actReplacementGrants: input.grants ?? null,
    updatedAt: UPDATED_AT,
  };
  const packageUpdate = jest.fn().mockImplementation(async ({ data }: { data: unknown }) => {
    Object.assign(pkg, data);
    return { ...pkg };
  });
  const prisma = {
    contractDocumentPackage: { update: packageUpdate },
    contractDocumentSigningSession: {
      findMany: jest
        .fn()
        .mockImplementation(async ({ where }: { where: { packageId: string; status: string } }) =>
          (input.sessions ?? [])
            .filter((row) => row.packageId === where.packageId && row.status === where.status)
            .map((row) => ({ documents: row.documents })),
        ),
    },
  } as unknown as PrismaService;
  const crud = {
    findOne: jest.fn().mockImplementation(async () => ({ ...pkg })),
    update: jest.fn().mockResolvedValue({ ...pkg }),
  };
  const service = new ContractDocumentPackageActReplacementService(prisma, crud as never);
  return { pkg, prisma, crud, service, packageUpdate };
}

describe('ContractDocumentPackageActReplacementService.unlockActReplacement', () => {
  it('открывает замену актов и сохраняет, кто открыл', async () => {
    const harness = makeHarness();

    await harness.service.unlockActReplacement(
      PACKAGE_ID,
      ['workStart', 'contractClose'],
      'admin-1',
    );

    const { actReplacementGrants, updatedAt } = harness.packageUpdate.mock.calls[0][0].data as {
      actReplacementGrants: Record<string, { grantedById: string | null }>;
      updatedAt: Date;
    };
    expect(Object.keys(actReplacementGrants).sort()).toEqual(['contractClose', 'workStart']);
    expect(actReplacementGrants.workStart.grantedById).toBe('admin-1');
    expect(actReplacementGrants.contractClose.grantedById).toBe('admin-1');
    // Разрешение — не изменение договора: дата изменения пакета остаётся прежней.
    expect(updatedAt).toBe(UPDATED_AT);
  });

  it('не перезаписывает уже открытое разрешение другого акта', async () => {
    const existing = {
      contractClose: { grantedById: 'admin-0', grantedAt: '2026-12-20T09:00:00.000Z' },
    };
    const harness = makeHarness({ grants: existing });

    await harness.service.unlockActReplacement(PACKAGE_ID, ['workStart'], 'admin-1');

    const { actReplacementGrants } = harness.packageUpdate.mock.calls[0][0].data as {
      actReplacementGrants: Record<string, unknown>;
    };
    expect(actReplacementGrants.contractClose).toEqual(existing.contractClose);
    expect(actReplacementGrants.workStart).toMatchObject({ grantedById: 'admin-1' });
  });

  it('дубли актов в запросе не мешают', async () => {
    const harness = makeHarness();

    await harness.service.unlockActReplacement(PACKAGE_ID, ['workStart', 'workStart'], 'admin-1');

    const { actReplacementGrants } = harness.packageUpdate.mock.calls[0][0].data as {
      actReplacementGrants: Record<string, unknown>;
    };
    expect(Object.keys(actReplacementGrants)).toEqual(['workStart']);
  });

  it('неприкреплённый акт открыть нельзя — заменять нечего', async () => {
    const form = attachedActsForm();
    delete form.repairWorkStartActPhotoUrl;
    const harness = makeHarness({ formData: form });

    await expect(
      harness.service.unlockActReplacement(PACKAGE_ID, ['workStart'], 'admin-1'),
    ).rejects.toThrow('Акт начала работ не прикреплён');
    expect(harness.packageUpdate).not.toHaveBeenCalled();
  });

  it('акт, подписанный по ЭП, открыть нельзя — файл принадлежит подписи', async () => {
    const harness = makeHarness({ sessions: [signedSession('s-act', 'actAcceptance')] });

    await expect(
      harness.service.unlockActReplacement(PACKAGE_ID, ['contractClose'], 'admin-1'),
    ).rejects.toThrow('Акт сдачи-приёмки подписан по ЭП');
    expect(harness.packageUpdate).not.toHaveBeenCalled();
  });

  it('у продуктового направления нельзя открыть акт начала работ', async () => {
    const harness = makeHarness({ kind: 'WINDOWS' });

    await expect(
      harness.service.unlockActReplacement(PACKAGE_ID, ['workStart'], 'admin-1'),
    ).rejects.toThrow('нет акта начала работ');
    expect(harness.packageUpdate).not.toHaveBeenCalled();
  });

  it('ошибка одного акта не открывает замену остальных', async () => {
    const harness = makeHarness({ sessions: [signedSession('s-act', 'actAcceptance')] });

    await expect(
      harness.service.unlockActReplacement(PACKAGE_ID, ['workStart', 'contractClose'], 'admin-1'),
    ).rejects.toThrow();
    expect(harness.packageUpdate).not.toHaveBeenCalled();
  });
});

describe('ContractDocumentPackageActReplacementService.lockActReplacement', () => {
  it('закрывает только указанные разрешения', async () => {
    const harness = makeHarness({
      grants: {
        workStart: { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' },
        contractClose: { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' },
      },
    });

    await harness.service.lockActReplacement(PACKAGE_ID, ['workStart']);

    const { actReplacementGrants } = harness.packageUpdate.mock.calls[0][0].data as {
      actReplacementGrants: Record<string, unknown>;
    };
    expect(Object.keys(actReplacementGrants)).toEqual(['contractClose']);
  });

  it('без открытых разрешений колонка очищается в NULL', async () => {
    const harness = makeHarness();

    await harness.service.lockActReplacement(PACKAGE_ID, ['workStart', 'contractClose']);

    const { actReplacementGrants } = harness.packageUpdate.mock.calls[0][0].data as {
      actReplacementGrants: unknown;
    };
    expect(actReplacementGrants).toBe(Prisma.DbNull);
  });
});

describe('ContractDocumentPackageActReplacementService.replaceAct', () => {
  const GRANTS = {
    workStart: { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' },
    contractClose: { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' },
  };

  it('без разрешения супер-админа акт заменить нельзя', async () => {
    const harness = makeHarness();

    const attempt = harness.service.replaceAct(
      PACKAGE_ID,
      { act: 'workStart', signedAt: '2026-11-12', photoUrl: RIGHT_PHOTO },
      { id: 'manager-1', role: 'MANAGER' },
    );
    await expect(attempt).rejects.toThrow(ForbiddenException);
    await expect(attempt).rejects.toThrow('Замена акта начала работ для этого договора не открыта');
    expect(harness.crud.update).not.toHaveBeenCalled();
  });

  it('меняет дату и файл акта на указанные и израсходует разрешение', async () => {
    const harness = makeHarness({ grants: GRANTS });
    const actor = { id: 'manager-1', role: 'MANAGER' };

    await harness.service.replaceAct(
      PACKAGE_ID,
      { act: 'workStart', signedAt: '2026-11-12', photoUrl: RIGHT_PHOTO },
      actor,
    );

    const [id, dto, savedById, actorRole, extraData] = harness.crud.update.mock.calls[0];
    expect(id).toBe(PACKAGE_ID);
    // FormData — из хранимой: подменены только поля акта, служебные ключи на месте.
    expect(dto.formData).toEqual({
      ...attachedActsForm(),
      repairWorkStartActSignedAt: '2026-11-12',
      repairWorkStartActPhotoUrl: RIGHT_PHOTO,
    });
    expect(dto.recordVersion).toBe(true);
    expect(savedById).toBe('manager-1');
    expect(actorRole).toBe('MANAGER');
    // Разрешение этого акта израсходовано, разрешение другого акта осталось.
    expect(extraData).toEqual({ actReplacementGrants: { contractClose: GRANTS.contractClose } });
  });

  it('последнее разрешение после замены очищается в NULL', async () => {
    const harness = makeHarness({ grants: { contractClose: GRANTS.contractClose } });

    await harness.service.replaceAct(PACKAGE_ID, {
      act: 'contractClose',
      signedAt: '2026-12-05',
      photoUrl: '/uploads/contract-document-packages/contract-close-acts/right.jpg',
    });

    const extraData = harness.crud.update.mock.calls[0][4] as { actReplacementGrants: unknown };
    expect(extraData.actReplacementGrants).toBe(Prisma.DbNull);
  });

  it('дата акта из будущего отклоняется — акт не заменён', async () => {
    const harness = makeHarness({ grants: GRANTS });

    await expect(
      harness.service.replaceAct(PACKAGE_ID, {
        act: 'workStart',
        signedAt: '2999-01-01',
        photoUrl: RIGHT_PHOTO,
      }),
    ).rejects.toThrow('Дата акта не может быть в будущем');
    expect(harness.crud.update).not.toHaveBeenCalled();
  });

  it('несуществующий календарный день отклоняется', async () => {
    const harness = makeHarness({ grants: GRANTS });

    await expect(
      harness.service.replaceAct(PACKAGE_ID, {
        act: 'workStart',
        signedAt: '2026-02-30',
        photoUrl: RIGHT_PHOTO,
      }),
    ).rejects.toThrow('Укажите дату акта');
    expect(harness.crud.update).not.toHaveBeenCalled();
  });

  it('акт, подписанный по ЭП после открытия замены, заменить нельзя', async () => {
    const harness = makeHarness({
      grants: GRANTS,
      sessions: [signedSession('s-act', 'actStart')],
    });

    await expect(
      harness.service.replaceAct(PACKAGE_ID, {
        act: 'workStart',
        signedAt: '2026-11-12',
        photoUrl: RIGHT_PHOTO,
      }),
    ).rejects.toThrow('подписан по ЭП');
    expect(harness.crud.update).not.toHaveBeenCalled();
  });

  it('если акт откреплён, разрешение не даёт его «заменить»', async () => {
    const form = attachedActsForm();
    delete form.repairContractCloseActPhotoUrl;
    const harness = makeHarness({ formData: form, grants: GRANTS });

    await expect(
      harness.service.replaceAct(PACKAGE_ID, {
        act: 'contractClose',
        signedAt: '2026-12-05',
        photoUrl: RIGHT_PHOTO,
      }),
    ).rejects.toThrow('Акт сдачи-приёмки не прикреплён');
    expect(harness.crud.update).not.toHaveBeenCalled();
  });
});

describe('ContractDocumentPackageActReplacementService — внедрение зависимостей', () => {
  it('Nest разрешает зависимости по типам параметров: классы-провайдеры импортированы значениями', () => {
    // «import type» для инжектимого класса стирает тип — в метаданных остаётся Object,
    // и приложение падает на старте с UnknownDependenciesException.
    const paramTypes = (Reflect.getMetadata(
      'design:paramtypes',
      ContractDocumentPackageActReplacementService,
    ) ?? []) as unknown[];

    expect(paramTypes).toEqual([PrismaService, ContractDocumentPackageCrudService]);
  });
});
