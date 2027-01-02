import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import type { RequestWithUser } from '../common/types/request-with-user.types';
import { ContractDocumentSigningService } from './contract-document-signing.service';
import { SigningCompletionService } from './finalize/signing-completion.service';
import {
  persistSigningPhotoReport,
  signingStageAllowsPhotoReport,
  validateSigningPhotoFiles,
} from './signing-photo-report';
import { persistSigningSessionDocuments } from './signing-session-documents';
import { detectSigningStage } from './stage/signing-stage';

const UPLOAD_FIELD_DOCUMENTS = 'files';
const UPLOAD_FIELD_PHOTOS = 'photoReportFiles';

const CRM_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MODERATOR',
  'SUPPORT',
  'MANAGER',
  'TECHNOLOGIST',
  'BRIGADIER',
  'LEAD_SPECIALIST_FURNITURE',
  'LEAD_SPECIALIST_WINDOWS_DOORS',
  'SURVEYOR',
  'DRIVER',
  'INSTALLER',
] as const;

type CreateBody = {
  documentsMeta?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  managerNote?: string;
  expiresInDays?: string;
  sendEmail?: string;
  /** Реквизиты Подрядчика для штампа ПЭП («ООО «…», ИНН …»). Если пусто — глобальный профиль направления. */
  contractorLabel?: string;
  /** Подписант со стороны Подрядчика для штампа ПЭП (ФИО + основание). */
  contractorSignatory?: string;
  /** QR-коды для оплаты (до 2) для страницы подписания: JSON `[{"url":"…","title":"…"}]`. */
  paymentQrs?: string;
};

@Controller('admin/contract-document-packages')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...CRM_ROLES)
export class ContractDocumentSigningAdminController {
  constructor(
    private readonly signing: ContractDocumentSigningService,
    private readonly completion: SigningCompletionService,
  ) {}

  @Get(':packageId/signing-sessions')
  list(@Param('packageId') packageId: string) {
    return this.signing.listForPackage(packageId);
  }

  @Post(':packageId/signing-sessions')
  @UseInterceptors(
    // Одна точка входа для двух полей: documents — «files», фотоотчёт — «photoReportFiles».
    AnyFilesInterceptor({
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024, files: 32 },
    }),
  )
  async create(
    @Param('packageId') packageId: string,
    @UploadedFiles() uploaded: Express.Multer.File[],
    @Body() body: CreateBody,
    @Req() req: RequestWithUser,
  ) {
    const files = (uploaded ?? []).filter((f) => f.fieldname === UPLOAD_FIELD_DOCUMENTS);
    const photoFiles = (uploaded ?? []).filter((f) => f.fieldname === UPLOAD_FIELD_PHOTOS);
    let metas: Array<{
      tabId: string;
      label: string;
      isExternalFile?: boolean;
      unsignedAttachment?: boolean;
    }> = [];
    try {
      const raw = body.documentsMeta ? JSON.parse(body.documentsMeta) : [];
      if (!Array.isArray(raw)) throw new Error('not array');
      metas = raw.map(
        (row: {
          tabId?: string;
          label?: string;
          isExternalFile?: boolean;
          unsignedAttachment?: boolean;
        }) => ({
          tabId: String(row.tabId || '').trim(),
          label: String(row.label || '').trim() || String(row.tabId || 'Документ'),
          isExternalFile: row.isExternalFile === true,
          unsignedAttachment: row.unsignedAttachment === true,
        }),
      );
    } catch {
      throw new BadRequestException('Некорректный documentsMeta (ожидается JSON-массив)');
    }
    if (!metas.length || metas.some((m) => !m.tabId)) {
      throw new BadRequestException('Укажите документы для отправки');
    }
    let paymentQrs: Array<{ url: string; title?: string }> = [];
    if (body.paymentQrs) {
      try {
        const raw = JSON.parse(body.paymentQrs);
        if (!Array.isArray(raw)) throw new Error('not array');
        paymentQrs = raw
          .slice(0, 2)
          .map((row: { url?: unknown; title?: unknown }) => ({
            url: String(row?.url ?? '')
              .trim()
              .slice(0, 320),
            title: String(row?.title ?? '')
              .trim()
              .slice(0, 120),
          }))
          .filter((row: { url: string }) => row.url.length > 0);
      } catch {
        throw new BadRequestException('Некорректный paymentQrs (ожидается JSON-массив)');
      }
    }
    // До записи файлов на диск: смета «Ремонта» + правила этапов подписания.
    await this.signing.assertCanCreateSigningSession(packageId, metas);
    // Фотоотчёт (цифровая приёмка) — только к актам; формат проверяем по содержимому.
    if (photoFiles.length) {
      const stageInfo = detectSigningStage(metas);
      if (!signingStageAllowsPhotoReport(stageInfo.stage)) {
        throw new BadRequestException(
          'Фотоотчёт прикрепляется к акту сдачи-приёмки или акту начала работ — выберите акт в составе документов.',
        );
      }
      validateSigningPhotoFiles(photoFiles);
    }
    const docs = persistSigningSessionDocuments(packageId, metas, files);
    const photoReport = photoFiles.length
      ? await persistSigningPhotoReport(packageId, photoFiles)
      : [];
    const expiresInDays = body.expiresInDays ? Number(body.expiresInDays) : undefined;
    const sendEmail = body.sendEmail === '1' || body.sendEmail === 'true';
    return this.signing.createSession({
      packageId,
      createdById: req.user?.id ?? null,
      documents: docs,
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      customerEmail: body.customerEmail,
      managerNote: body.managerNote,
      expiresInDays,
      sendEmail,
      contractorLabel: body.contractorLabel?.trim().slice(0, 300) || null,
      contractorSignatory: body.contractorSignatory?.trim().slice(0, 300) || null,
      paymentQrs,
      photoReport,
    });
  }

  @Post(':packageId/signing-sessions/:sessionId/cancel')
  cancel(@Param('packageId') packageId: string, @Param('sessionId') sessionId: string) {
    return this.signing.cancelSession(packageId, sessionId);
  }

  /** (Пере)генерация подписанных копий с отметками ЭП и единого PDF-комплекта. */
  @Post(':packageId/signing-sessions/:sessionId/finalize')
  finalize(
    @Param('packageId') packageId: string,
    @Param('sessionId') sessionId: string,
    @Body() body?: { email?: boolean },
  ) {
    // email: false — переформирование по кнопке из админки без повторного письма заказчику.
    return this.completion.finalizeSession(packageId, sessionId, {
      skipEmail: body?.email === false,
    });
  }
}
