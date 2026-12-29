import { BadRequestException, Injectable } from '@nestjs/common';
import { ContractDocumentPackageStatus } from '@prisma/client';

import { PrismaService } from '../../../database/prisma.service';
import { ContractDocumentPackageCrudService } from '../contract-document-package-crud.service';
import { buildReSignedFormData } from '../form/contract-conclusion-resign';

/**
 * Супер-админ: повторное подписание договора после отмены подписания — с прежними датой
 * заключения, суммами и подписанными Д/с; правки, внесённые после отмены, сохраняются.
 * Признаки подписания берутся из последнего снимка подписанного состояния (журнал версий),
 * поэтому правило «подписание только сегодняшней датой» здесь не применяется.
 */
@Injectable()
export class ContractDocumentPackageSigningReSignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crud: ContractDocumentPackageCrudService,
  ) {}

  async reSign(id: string, actorUserId?: string | null) {
    const row = await this.crud.findOne(id);
    if (row.status !== ContractDocumentPackageStatus.IN_PROGRESS) {
      throw new BadRequestException(
        'Повторное подписание доступно только после отмены подписания — пока договор «В работе»',
      );
    }

    const signedVersion = await this.prisma.contractDocumentPackageVersion.findFirst({
      where: { packageId: id, status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED },
      orderBy: { versionNumber: 'desc' },
    });
    if (!signedVersion) {
      throw new BadRequestException(
        'Нет снимка предыдущего подписания — подпишите договор обычным способом',
      );
    }

    const built = buildReSignedFormData(row.formData, signedVersion.formData);
    if (!built.ok) {
      throw new BadRequestException(built.error);
    }

    // Общее подписание: номер договора, фиксация сметы, журнал оплат, план-график, з/п, версия.
    await this.crud.update(
      id,
      {
        formData: built.formData,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        recordVersion: true,
      },
      actorUserId ?? null,
      'SUPER_ADMIN',
      undefined,
      { skipSigningDateRule: true },
    );
    return this.crud.findOne(id);
  }
}
