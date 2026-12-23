import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ContractDocumentPackageKind, Prisma } from '@prisma/client';

import { PrismaService } from '../../../database/prisma.service';
import { loadSignedStageTabIds } from '../../../contract-document-signing/stage/signing-stage-evidence';
// Не `import type`: Nest разрешает зависимости по типам параметров конструктора на этапе выполнения.
import { ContractDocumentPackageCrudService } from '../contract-document-package-crud.service';
import {
  type ContractActKind,
  type ContractActReplacementGrants,
  assertContractActDateIsNotFuture,
  contractActLabel,
  contractActLabelGenitive,
  contractActStageTab,
  isContractActAttached,
  readContractActReplacementGrants,
  withReplacedContractAct,
  withUnlockedContractActs,
  withoutContractActs,
} from '../form/act-replacement';

type ActReplacementGrantsDbValue =
  Prisma.ContractDocumentPackageUpdateInput['actReplacementGrants'];

/** Без открытых разрешений колонка хранит NULL, а не JSON `null` или `{}`. */
function grantsToDb(grants: ContractActReplacementGrants): ActReplacementGrantsDbValue {
  return Object.keys(grants).length > 0 ? (grants as Prisma.InputJsonValue) : Prisma.DbNull;
}

type PackageActState = {
  kind: ContractDocumentPackageKind;
  formData: unknown;
};

/**
 * Замена актов договора, прикреплённых ошибочно: супер-админ открывает замену
 * для актов конкретного договора (по просьбе менеджера), после чего акт один раз
 * можно заменить. Разрешения хранятся в колонке пакета `actReplacementGrants` —
 * отдельно от formData, чтобы автосохранение редактора не могло их затереть
 * или выставить самому.
 */
@Injectable()
export class ContractDocumentPackageActReplacementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crud: ContractDocumentPackageCrudService,
  ) {}

  /** Супер-админ: открыть замену актов договора — по одному разрешению на каждый акт. */
  async unlockActReplacement(
    id: string,
    acts: readonly ContractActKind[],
    grantedById?: string | null,
  ) {
    const row = await this.crud.findOne(id);
    const uniqueActs = [...new Set(acts)];
    const signedStageTabs = await loadSignedStageTabIds(this.prisma, id);
    for (const act of uniqueActs) {
      this.assertActReplaceable(row, act, signedStageTabs);
    }
    const grants = withUnlockedContractActs(
      readContractActReplacementGrants(row.actReplacementGrants),
      uniqueActs,
      { grantedById: grantedById ?? null, grantedAt: new Date().toISOString() },
    );
    await this.saveGrants(id, grants, row.updatedAt);
    return this.crud.findOne(id);
  }

  /** Супер-админ: закрыть ещё не использованные разрешения на замену. */
  async lockActReplacement(id: string, acts: readonly ContractActKind[]) {
    const row = await this.crud.findOne(id);
    const grants = withoutContractActs(
      readContractActReplacementGrants(row.actReplacementGrants),
      acts,
    );
    await this.saveGrants(id, grants, row.updatedAt);
    return this.crud.findOne(id);
  }

  /**
   * Замена прикреплённого акта — новая дата и файл вместо неверных. Требует
   * открытого супер-админом разрешения; оно израсходуется вместе с записью акта.
   * FormData строится из хранимой — данные клиента не используются, поэтому
   * защита устаревшей формы (preserveRemoteSigningStateOnUpdate) здесь не применяется.
   */
  async replaceAct(
    id: string,
    input: { act: ContractActKind; signedAt: string; photoUrl: string },
    actor?: { id?: string | null; role?: string | null },
  ) {
    const row = await this.crud.findOne(id);
    const grants = readContractActReplacementGrants(row.actReplacementGrants);
    if (!grants[input.act]) {
      throw new ForbiddenException(
        `Замена ${contractActLabelGenitive(input.act)} для этого договора не открыта. ` +
          'Попросите супер-администратора открыть замену.',
      );
    }
    const signedStageTabs = await loadSignedStageTabIds(this.prisma, id);
    this.assertActReplaceable(row, input.act, signedStageTabs);
    assertContractActDateIsNotFuture(input.signedAt);
    const formData = withReplacedContractAct(row.formData, input.act, input);
    // Общий PATCH даёт те же побочные эффекты, что и первое прикрепление акта:
    // снимок версии с автором, план-график ремонта, расчёт з/п, снимок в журнале ДП.
    return this.crud.update(
      id,
      { formData, recordVersion: true },
      actor?.id ?? null,
      actor?.role ?? null,
      { actReplacementGrants: grantsToDb(withoutContractActs(grants, [input.act])) },
    );
  }

  /** Заменить можно только прикреплённый вручную акт: подписанный по ЭП файл принадлежит подписи. */
  private assertActReplaceable(
    row: PackageActState,
    act: ContractActKind,
    signedStageTabs: ReadonlySet<string>,
  ): void {
    if (act === 'workStart' && row.kind !== ContractDocumentPackageKind.REPAIR) {
      throw new BadRequestException('У этого направления нет акта начала работ');
    }
    const label = contractActLabel(act);
    if (!isContractActAttached(row.formData, act)) {
      throw new BadRequestException(`${label} не прикреплён — заменять нечего`);
    }
    if (signedStageTabs.has(contractActStageTab(act))) {
      throw new BadRequestException(`${label} подписан по ЭП — замена файла недоступна`);
    }
  }

  private async saveGrants(
    id: string,
    grants: ContractActReplacementGrants,
    previousUpdatedAt: Date,
  ): Promise<void> {
    await this.prisma.contractDocumentPackage.update({
      where: { id },
      data: {
        actReplacementGrants: grantsToDb(grants),
        // Разрешение — не изменение договора: дата изменения (сортировка в списках) остаётся прежней.
        updatedAt: previousUpdatedAt,
      },
    });
  }
}
