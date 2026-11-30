import { Injectable, Logger } from '@nestjs/common';
import { ContractDocumentSigningSessionStatus } from '@prisma/client';

import { PrismaService } from '../database/prisma.service';
import { ContractDocumentNumberingService } from '../contract-document-numbering/contract-document-numbering.service';
import { SigningCompletionService } from './finalize/signing-completion.service';
import { SigningPackageMarkerService } from './signing-package-marker.service';
import { addendumOrdinalFromTab } from './stage/signing-stage';
import { signedStageTabsOfSession } from './stage/signing-stage-evidence';

/** Дата подписания акта (YYYY-MM-DD) по московскому времени. */
function moscowDateOnly(date: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(date);
}

/**
 * Побочные эффекты подписания по этапам (кроме заключения договора):
 * отметки актов и доп. соглашений в formData пакета, а также отзыв сессий ЭП:
 * активных — при ручном подписании договора, подписанных — при отмене подписания.
 * Подпись уже зафиксирована — ошибка эффектов не отменяет её
 * (комплект можно (пере)сформировать из админки).
 */
@Injectable()
export class SigningStageEffectsService {
  private readonly logger = new Logger(SigningStageEffectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contractNumbering: ContractDocumentNumberingService,
    private readonly marker: SigningPackageMarkerService,
    private readonly completion: SigningCompletionService,
  ) {}

  /**
   * Договор подписан вручную (не через ЭП): активные сессии ЭП отзываем,
   * маркер `_remoteSigning` затираем — чтобы в списке договоров не висело
   * «На согласовании» рядом со статусом «Подписан».
   */
  async cancelActiveSessionsOnManualConclusion(packageId: string): Promise<number> {
    const active = await this.prisma.contractDocumentSigningSession.findMany({
      where: {
        packageId,
        status: {
          in: [
            ContractDocumentSigningSessionStatus.PENDING,
            ContractDocumentSigningSessionStatus.VIEWED,
          ],
        },
      },
      select: { id: true },
    });
    if (active.length > 0) {
      await this.prisma.contractDocumentSigningSession.updateMany({
        where: { id: { in: active.map((s) => s.id) } },
        data: { status: ContractDocumentSigningSessionStatus.CANCELLED },
      });
      for (const s of active) {
        await this.contractNumbering.releaseHoldsForSession(s.id);
      }
    }
    await this.marker.clearRemoteSigningMarker(packageId);
    return active.length;
  }

  /**
   * Отмена подписания (супер-админ): подписанные (SIGNED) сессии ЭП указанных
   * этапных документов отзываются. Пока сессия SIGNED, она остаётся
   * доказательством подписания («Договор уже подписан», бейдж «подписан ЭП»)
   * даже после отката formData и статуса пакета. Статус — CANCELLED («Отозвано»):
   * ссылка заказчика гаснет, а дата, подписант и подписанный комплект остаются
   * в сессии как история. Сессии остальных документов пакета не затрагиваются.
   */
  async revokeSignedSessionsForStageTabs(
    packageId: string,
    stageTabs: readonly string[],
  ): Promise<number> {
    if (stageTabs.length === 0) return 0;
    const wanted = new Set(stageTabs);
    const signed = await this.prisma.contractDocumentSigningSession.findMany({
      where: { packageId, status: ContractDocumentSigningSessionStatus.SIGNED },
      select: { id: true, documents: true },
    });
    const ids = signed
      .filter((row) => signedStageTabsOfSession(row.documents).some((tab) => wanted.has(tab)))
      .map((row) => row.id);
    if (ids.length === 0) return 0;
    await this.prisma.contractDocumentSigningSession.updateMany({
      where: { id: { in: ids }, status: ContractDocumentSigningSessionStatus.SIGNED },
      data: { status: ContractDocumentSigningSessionStatus.CANCELLED },
    });
    return ids.length;
  }

  /**
   * Подписание акта: сначала подписанные копии (нужен PDF акта с отметкой ЭП),
   * затем отметки в formData — дата акта и файл вместо фото.
   */
  async applyActEffects(input: {
    packageId: string;
    stage: 'ACT_START' | 'ACT_ACCEPTANCE';
    stageTab: string | null;
    sessionId: string;
    signedAt: Date;
    signingMarker: Record<string, unknown>;
  }): Promise<void> {
    let actProofUrl: string | null = null;
    try {
      const artifacts = await this.completion.finalizeSignedArtifacts(input.sessionId);
      if (artifacts) {
        actProofUrl =
          artifacts.documents.find((d) => d.tabId === input.stageTab)?.signedFileUrl ??
          artifacts.signedPackageUrl;
      }
    } catch (err) {
      this.logger.error(
        `Не удалось сформировать подписанный комплект (сессия ${input.sessionId}): ${(err as Error).message}`,
      );
    }
    const actDate = moscowDateOnly(input.signedAt);
    const extraFormFields =
      input.stage === 'ACT_START'
        ? {
            repairWorkStartActSignedAt: actDate,
            ...(actProofUrl ? { repairWorkStartActPhotoUrl: actProofUrl } : {}),
          }
        : {
            repairContractCloseActSignedAt: actDate,
            ...(actProofUrl ? { repairContractCloseActPhotoUrl: actProofUrl } : {}),
            repairContractClosed: true,
            contractClosed: true,
          };
    await this.marker.patch(input.packageId, input.signingMarker, {
      extraFormFields,
      recordVersion: true,
    });
  }

  /**
   * Подписание Д/с: слоту выставляется SIGNED с датой ЭП-подписи — та же отметка,
   * что и ручной чекбокс «Д/с №… подписано» в хабе. Отметка оплаты (paidAt)
   * сохраняется — отмена оплаты отдельное действие. Если слот уже не OPEN
   * (отмечен вручную за время жизни ссылки) — отметка не перезаписывается.
   */
  async applyAddendumEffects(input: {
    packageId: string;
    stageTab: string | null;
    sessionId: string;
    signedAt: Date;
    signingMarker: Record<string, unknown>;
    packageFormData: unknown;
  }): Promise<void> {
    const ordinal = addendumOrdinalFromTab(input.stageTab);
    const pkgForm =
      input.packageFormData &&
      typeof input.packageFormData === 'object' &&
      !Array.isArray(input.packageFormData)
        ? { ...(input.packageFormData as Record<string, unknown>) }
        : {};
    const slots = Array.isArray(pkgForm.addendumSlots)
      ? [...(pkgForm.addendumSlots as unknown[])]
      : [];
    const slotIndex = (ordinal ?? 0) - 1;
    const slot = slots[slotIndex];
    if (
      slot &&
      typeof slot === 'object' &&
      !Array.isArray(slot) &&
      (slot as Record<string, unknown>).status === 'OPEN'
    ) {
      slots[slotIndex] = {
        ...slot,
        status: 'SIGNED',
        signedAt: input.signedAt.toISOString(),
      };
      await this.marker.patch(input.packageId, input.signingMarker, {
        extraFormFields: { addendumSlots: slots },
        recordVersion: true,
      });
      return;
    }
    this.logger.warn(
      `Слот Д/с №${ordinal} уже не в статусе OPEN — отметка не перезаписана (сессия ${input.sessionId})`,
    );
    await this.marker.patch(input.packageId, input.signingMarker);
  }
}
