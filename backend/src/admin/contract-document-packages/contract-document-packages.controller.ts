import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import * as fs from 'fs';
import * as path from 'path';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { decodeMultipartFilename } from '../../common/utils/upload-filename.util';
import type { RequestWithUser } from '../../common/types/request-with-user.types';
import { ContractDocumentPaymentInvoicesService } from './invoices/contract-document-payment-invoices.service';
import { ContractDocumentPaymentInvoiceEpService } from './invoices/contract-document-payment-invoice-ep.service';
import { ContractDocumentPackagePaymentsService } from './payments/contract-document-package-payments.service';
import { ContractDocumentPackageInstallerAdvancesService } from './payments/contract-document-package-installer-advances.service';
import { ContractDocumentPackagesService } from './contract-document-packages.service';
import { ContractDocumentPackageDiagnosticExportService } from './contract-document-package-diagnostic-export.service';
import { ContractDocumentNumberingService } from '../../contract-document-numbering/contract-document-numbering.service';
import { CreateContractDocumentPaymentInvoiceDto } from './dto/invoices/create-contract-document-payment-invoice.dto';
import { CreateFreePaymentInvoiceDto } from './dto/invoices/create-free-payment-invoice.dto';
import { PreviewContractNumberDto } from './dto/preview-contract-number.dto';
import { ReleaseContractNumbersDto } from './dto/release-contract-numbers.dto';
import { ReserveContractNumbersDto } from './dto/reserve-contract-numbers.dto';
import { CreateContractDocumentPackageDto } from './dto/create-contract-document-package.dto';
import { RevertAddendumSigningDto } from './dto/revert-addendum-signing.dto';
import { ActReplacementActsDto } from './dto/act-replacement/act-replacement-acts.dto';
import { ReplaceContractActDto } from './dto/act-replacement/replace-contract-act.dto';
import type { ContractActKind } from './form/act-replacement';
import { SetGlobalExecutorProfilesDto } from './dto/settings/set-global-executor-profiles.dto';
import { SetGlobalContractTemplatesDto } from './dto/settings/set-global-contract-templates.dto';
import { SetGlobalSignatoryProfilesDto } from './dto/settings/set-global-signatory-profiles.dto';
import { SetGlobalEstimatePresetsDto } from './dto/settings/set-global-estimate-presets.dto';
import { SetGlobalContractTemplateDto } from './dto/settings/set-global-contract-template.dto';
import { CreateContractDocumentPackagePaymentDto } from './dto/payments/create-contract-document-package-payment.dto';
import { CreateContractDocumentPackageInstallerAdvanceDto } from './dto/payments/create-contract-document-package-installer-advance.dto';
import { UpdateContractDocumentPackageInstallerAdvanceDto } from './dto/payments/update-contract-document-package-installer-advance.dto';
import { UpdateContractDocumentPackageDto } from './dto/update-contract-document-package.dto';
import { UpdateContractDocumentPackagePaymentDto } from './dto/payments/update-contract-document-package-payment.dto';
import {
  ApplyRepairWorkPeriodToAllDto,
  SetRepairContractSettingsDto,
} from './dto/settings/set-repair-settings.dto';
import {
  ApplyWorkPeriodToAllByKindDto,
  SetWorkPeriodSettingsByKindDto,
} from './dto/settings/set-work-period-settings-by-kind.dto';
import { SetRepairWorkOrderSettingsDto } from './dto/settings/set-repair-work-order-settings.dto';
import { SetDoorsContractSettingsDto } from './dto/settings/set-doors-settings.dto';
import { SetWindowsWorkOrderMarkupDto } from './dto/settings/set-windows-work-order-markup.dto';
import { SetWorkOrderMarkupByKindDto } from './dto/settings/set-work-order-markup-by-kind.dto';
import { SetWindowsContractSettingsDto } from './dto/settings/set-windows-settings.dto';
import { SetCeilingsPriceListDto } from './dto/settings/set-ceilings-price-list.dto';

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

const repairWorkStartActsDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'work-start-acts',
);

const repairContractCloseActsDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'contract-close-acts',
);

/** Фото актов договора: каталог вида акта, префикс имени файла и сегмент публичного URL. */
const ACT_PHOTO_UPLOADS = {
  workStart: {
    dir: repairWorkStartActsDir,
    urlDir: 'work-start-acts',
    prefix: 'work-start-act',
  },
  contractClose: {
    dir: repairContractCloseActsDir,
    urlDir: 'contract-close-acts',
    prefix: 'contract-close-act',
  },
} as const;

type ActPhotoUploadKind = keyof typeof ACT_PHOTO_UPLOADS;

/** Фото акта: изображение до 8 МБ, имя файла `<вид>-<timestamp><расширение оригинала>`. */
function actPhotoUploadInterceptor(kind: ActPhotoUploadKind) {
  const { dir, prefix } = ACT_PHOTO_UPLOADS[kind];
  return FileInterceptor('file', {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        cb(null, dir);
      },
      filename: (_req, file, cb) => {
        cb(null, `${prefix}-${Date.now()}${path.extname(file.originalname) || '.jpg'}`);
      },
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowed = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname);
      if (!allowed) {
        cb(new BadRequestException('Допустимы только изображения: jpg, png, webp, gif'), false);
        return;
      }
      cb(null, true);
    },
  });
}

/** Публичный URL загруженного фото акта — путь относительно хоста API, как у остальных загрузок пакета. */
function uploadedActPhotoUrl(kind: ActPhotoUploadKind, filePath: string): string {
  return `/uploads/contract-document-packages/${ACT_PHOTO_UPLOADS[kind].urlDir}/${path.basename(filePath)}`;
}

const windowsSpecificationsDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'windows-specifications',
);

const executorRequisitesDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'executor-requisites',
);

const packageMeasurementsDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'measurements',
);

const packageDrawingsDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'drawings',
);

const packagePaymentProofsDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'payment-proofs',
);

const windowsAdditionalFilesDir = path.join(
  process.cwd(),
  'uploads',
  'contract-document-packages',
  'windows-additional-files',
);

/** Максимум фото замера в formData пакета (вкладка «Замер»). */
const PACKAGE_MEASUREMENT_PHOTOS_MAX = 5;

/** Максимум картинок с чертежами в formData пакета «Потолки» (вкладка «Чертежи»). */
const PACKAGE_DRAWING_PHOTOS_MAX = 10;

/** Максимум фото-подтверждений оплат (скринов чеков от клиентов) в formData пакета. */
const PACKAGE_PAYMENT_PROOF_PHOTOS_MAX = 12;

/** Максимум версий файла спецификации товарного пакета (вкладка «Спецификация»). */
const PACKAGE_SPECIFICATION_VERSIONS_MAX = 5;

/** Максимум дополнительных файлов на вкладке «Файлы» пакета «Окна». */
const PACKAGE_WINDOWS_ADDITIONAL_FILES_MAX = 20;

/** Число дополнительных файлов пакета «Окна» (вкладка «Файлы») в formData. */
function countPackageWindowsAdditionalFiles(formData: unknown): number {
  if (!formData || typeof formData !== 'object') return 0;
  const items = (formData as { windowsAdditionalFiles?: unknown }).windowsAdditionalFiles;
  if (!Array.isArray(items)) return 0;
  return items.filter((f): f is Record<string, unknown> => !!f && typeof f === 'object').length;
}

function countPackageMeasurementPhotos(formData: unknown): number {
  if (!formData || typeof formData !== 'object') return 0;
  const urls = (formData as { measurementPhotoUrls?: unknown }).measurementPhotoUrls;
  if (!Array.isArray(urls)) return 0;
  return urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).length;
}

/**
 * Число уже прикреплённых версий файла спецификации. Для пакетов, где файл был загружен
 * до ведения версий, массива нет — считаем legacy-поле `productSpecificationFileUrl` одной версией.
 */
function countPackageSpecificationVersions(formData: unknown): number {
  if (!formData || typeof formData !== 'object') return 0;
  const rec = formData as {
    productSpecificationVersions?: unknown;
    productSpecificationFileUrl?: unknown;
  };
  if (Array.isArray(rec.productSpecificationVersions)) {
    return rec.productSpecificationVersions.filter(
      (v): v is Record<string, unknown> => !!v && typeof v === 'object',
    ).length;
  }
  return typeof rec.productSpecificationFileUrl === 'string' &&
    rec.productSpecificationFileUrl.trim().length > 0
    ? 1
    : 0;
}

function countPackageDrawingPhotos(formData: unknown): number {
  if (!formData || typeof formData !== 'object') return 0;
  const urls = (formData as { drawingPhotoUrls?: unknown }).drawingPhotoUrls;
  if (!Array.isArray(urls)) return 0;
  return urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).length;
}

function countPackagePaymentProofPhotos(formData: unknown): number {
  if (!formData || typeof formData !== 'object') return 0;
  const urls = (formData as { paymentProofPhotoUrls?: unknown }).paymentProofPhotoUrls;
  if (!Array.isArray(urls)) return 0;
  return urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).length;
}

const WINDOWS_SPEC_BLOCKED_EXTENSIONS =
  /\.(exe|bat|cmd|com|msi|scr|dll|vbs|ps1|sh|jar|cpl|inf|reg|hta|msc|lnk|pif)$/i;

function sanitizeWindowsSpecificationStoredFilename(
  originalname: string,
  prefix = 'windows-spec',
): string {
  const decoded = decodeMultipartFilename(originalname);
  const ext = path.extname(decoded).toLowerCase();
  const base =
    path
      .basename(decoded, ext)
      .replace(/[^\w\u0400-\u04FF.\-()+ ]/gu, '_')
      .replace(/_+/g, '_')
      .slice(0, 80) || 'file';
  return `${prefix}-${Date.now()}-${base}${ext}`;
}

@Controller('admin/contract-document-packages')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...CRM_ROLES)
export class ContractDocumentPackagesController {
  constructor(
    private readonly service: ContractDocumentPackagesService,
    private readonly packagePayments: ContractDocumentPackagePaymentsService,
    private readonly packageInstallerAdvances: ContractDocumentPackageInstallerAdvancesService,
    private readonly paymentInvoices: ContractDocumentPaymentInvoicesService,
    private readonly paymentInvoiceEp: ContractDocumentPaymentInvoiceEpService,
    private readonly contractNumbering: ContractDocumentNumberingService,
    private readonly diagnosticExport: ContractDocumentPackageDiagnosticExportService,
  ) {}

  @Post()
  create(@Body() dto: CreateContractDocumentPackageDto, @Req() req: RequestWithUser) {
    return this.service.create(dto, req.user?.id);
  }

  @Get()
  findAll(
    @Query('kind') kind?: string,
    @Query('kinds') kindsRaw?: string,
    @Query('responsibleManagerId') responsibleManagerId?: string,
    @Query('statuses') statusesRaw?: string,
    @Query('search') search?: string,
    @Query('pipelineStatuses') pipelineStatusesRaw?: string,
    @Query('managerId') managerId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('directionIds') directionIdsRaw?: string,
    @Query('sortBy') sortByRaw?: string,
    @Query('sortOrder') sortOrderRaw?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('includeCounts') includeCountsRaw?: string,
    @Query('countsUserId') countsUserId?: string,
    @Query('countsMyDirectionIds') countsMyDirectionIdsRaw?: string,
    @Query('paginated') paginatedRaw?: string,
    @Query('epSigned') epSignedRaw?: string,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    const k = kind && allowed.has(kind) ? (kind as ContractDocumentPackageKind) : undefined;
    const kinds = (kindsRaw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter((item): item is ContractDocumentPackageKind => allowed.has(item));
    const allowedStatuses = new Set<string>(Object.values(ContractDocumentPackageStatus));
    const statuses = (statusesRaw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter((item): item is ContractDocumentPackageStatus => allowedStatuses.has(item));
    const allowedPipeline = new Set([
      'IN_PROJECT',
      'SIGNED',
      'WORK_IN_PROGRESS',
      'CLOSED',
      'REFUSED',
    ]);
    const pipelineStatuses = (pipelineStatusesRaw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter((item): item is 'IN_PROJECT' | 'SIGNED' | 'WORK_IN_PROGRESS' | 'CLOSED' | 'REFUSED' =>
        allowedPipeline.has(item),
      );
    const directionIds = (directionIdsRaw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const countsMyDirectionIds = (countsMyDirectionIdsRaw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const allowedSort = new Set([
      'date',
      'contractNumber',
      'status',
      'customer',
      'manager',
      'updatedAt',
    ]);
    const sortBy =
      sortByRaw && allowedSort.has(sortByRaw)
        ? (sortByRaw as 'date' | 'contractNumber' | 'status' | 'customer' | 'manager' | 'updatedAt')
        : undefined;
    const sortOrder = sortOrderRaw === 'asc' || sortOrderRaw === 'desc' ? sortOrderRaw : undefined;
    const page = pageRaw ? parseInt(pageRaw, 10) : undefined;
    const limit = limitRaw ? parseInt(limitRaw, 10) : undefined;
    const includeCounts =
      includeCountsRaw === '1' || includeCountsRaw === 'true' || includeCountsRaw === 'yes';
    const paginated =
      paginatedRaw === '1' || paginatedRaw === 'true' || paginatedRaw === 'yes' || page != null;
    const epSigned = epSignedRaw === '1' || epSignedRaw === 'true' || epSignedRaw === 'yes';

    return this.service.findAll({
      kind: k,
      kinds,
      responsibleManagerId: responsibleManagerId?.trim() || undefined,
      statuses,
      search: search?.trim() || undefined,
      pipelineStatuses,
      managerId: managerId?.trim() || undefined,
      dateFrom: dateFrom?.trim() || undefined,
      dateTo: dateTo?.trim() || undefined,
      directionIds,
      sortBy,
      sortOrder,
      page: Number.isFinite(page) ? page : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
      includeCounts,
      countsUserId: countsUserId?.trim() || undefined,
      countsMyDirectionIds,
      paginated,
      epSigned,
    });
  }

  @Get('trash')
  findTrash(
    @Query('kind') kind: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.findTrash(kind as ContractDocumentPackageKind, {
      search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 25,
    });
  }

  @Get('global-templates')
  getGlobalTemplate(@Query('kind') kind: string, @Query('tab') tab: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    if (!tab?.trim()) {
      throw new BadRequestException('Укажите query-параметр tab');
    }
    return this.service.getGlobalTemplate(kind as ContractDocumentPackageKind, tab.trim());
  }

  @Put('global-templates')
  @Roles('SUPER_ADMIN')
  setGlobalTemplate(@Body() dto: SetGlobalContractTemplateDto, @Req() req: RequestWithUser) {
    return this.service.setGlobalTemplate(dto, req.user?.id);
  }

  @Get('contract-templates')
  getGlobalContractTemplates(@Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.getGlobalContractTemplates(kind as ContractDocumentPackageKind);
  }

  @Put('contract-templates')
  @Roles('SUPER_ADMIN')
  setGlobalContractTemplates(
    @Body() dto: SetGlobalContractTemplatesDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.setGlobalContractTemplates(dto, req.user?.id);
  }

  @Get('contract-templates/trash')
  findContractTemplatesTrash(
    @Query('kind') kind: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.findContractTemplatesTrash(kind as ContractDocumentPackageKind, {
      search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 25,
    });
  }

  @Post('contract-templates/:presetId/restore')
  @Roles('SUPER_ADMIN')
  restoreContractTemplate(
    @Param('presetId') presetId: string,
    @Query('kind') kind: string,
    @Req() req: RequestWithUser,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.restoreContractTemplateFromTrash(
      kind as ContractDocumentPackageKind,
      presetId,
      req.user?.id,
    );
  }

  @Delete('contract-templates/:presetId')
  @Roles('SUPER_ADMIN')
  trashContractTemplate(
    @Param('presetId') presetId: string,
    @Query('kind') kind: string,
    @Req() req: RequestWithUser,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.trashContractTemplate(
      kind as ContractDocumentPackageKind,
      presetId,
      req.user?.id,
    );
  }

  @Get('estimate-presets')
  getGlobalEstimatePresets(@Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.getGlobalEstimatePresets(kind as ContractDocumentPackageKind);
  }

  @Get('estimate-presets/history')
  listGlobalEstimatePresetsHistory(@Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.listGlobalEstimatePresetsHistory(kind as ContractDocumentPackageKind);
  }

  @Put('estimate-presets')
  setGlobalEstimatePresets(@Body() dto: SetGlobalEstimatePresetsDto, @Req() req: RequestWithUser) {
    return this.service.setGlobalEstimatePresets(dto, req.user?.id);
  }

  /** Выгрузка реального расчёта (связка + объект + позиции каталога) в JSON-файл переноса. */
  @Get('estimate-presets/:presetId/export')
  @Roles('SUPER_ADMIN')
  exportEstimatePreset(@Query('kind') kind: string, @Param('presetId') presetId: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    const safeKind = (
      kind && allowed.has(kind) ? kind : ContractDocumentPackageKind.REPAIR
    ) as ContractDocumentPackageKind;
    return this.service.exportEstimatePreset(safeKind, presetId);
  }

  /** Загрузка файла переноса расчёта в текущую базу (создаёт копии с новыми id). */
  @Post('estimate-presets/import')
  @Roles('SUPER_ADMIN')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  importEstimatePreset(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: RequestWithUser,
  ) {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('Прикрепите JSON-файл переноса расчёта');
    }
    let payload: unknown;
    try {
      payload = JSON.parse(file.buffer.toString('utf8'));
    } catch {
      throw new BadRequestException('Файл не является корректным JSON');
    }
    return this.service.importEstimatePreset(
      payload as Parameters<typeof this.service.importEstimatePreset>[0],
      req.user?.id,
    );
  }

  @Get('ceilings-price-list')
  getCeilingsPriceList() {
    return this.service.getCeilingsPriceList();
  }

  @Put('ceilings-price-list')
  setCeilingsPriceList(@Body() dto: SetCeilingsPriceListDto, @Req() req: RequestWithUser) {
    return this.service.setCeilingsPriceList(dto, req.user?.id);
  }

  @Get('estimate-presets/trash')
  findEstimatePresetsTrash(
    @Query('kind') kind: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('mine') mine?: string,
    @Req() req?: RequestWithUser,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    const mineOnly = mine === '1' || mine === 'true';
    if (mineOnly && !req?.user?.id) {
      return {
        data: [],
        total: 0,
        page: page ? parseInt(page, 10) || 1 : 1,
        limit: limit ? parseInt(limit, 10) || 25 : 25,
        totalPages: 1,
      };
    }
    return this.service.findEstimatePresetsTrash(kind as ContractDocumentPackageKind, {
      search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 25,
      createdById: mineOnly ? req?.user?.id : undefined,
    });
  }

  @Post('estimate-presets/:presetId/restore')
  restoreEstimatePreset(@Param('presetId') presetId: string, @Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.restoreEstimatePresetFromTrash(
      kind as ContractDocumentPackageKind,
      presetId,
    );
  }

  @Delete('estimate-presets/:presetId')
  trashEstimatePreset(
    @Param('presetId') presetId: string,
    @Query('kind') kind: string,
    @Req() req: RequestWithUser,
  ) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.trashEstimatePreset(
      kind as ContractDocumentPackageKind,
      presetId,
      req.user?.id,
    );
  }

  @Get('executor-profiles')
  getGlobalExecutorProfiles(@Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.getGlobalExecutorProfiles(kind as ContractDocumentPackageKind);
  }

  @Put('executor-profiles')
  setGlobalExecutorProfiles(
    @Body() dto: SetGlobalExecutorProfilesDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.setGlobalExecutorProfiles(dto, req.user?.id);
  }

  /** PDF-файл с реквизитами исполнителя (карточка на странице «Реквизиты»). */
  @Post('executor-profiles/upload-requisites-pdf')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(executorRequisitesDir)) {
            fs.mkdirSync(executorRequisitesDir, { recursive: true });
          }
          cb(null, executorRequisitesDir);
        },
        filename: (_req, file, cb) => {
          const ext =
            path.extname(decodeMultipartFilename(file.originalname)).toLowerCase() || '.pdf';
          const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          cb(null, `executor-requisites-${unique}${ext}`);
        },
      }),
      limits: { fileSize: 20 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(decodeMultipartFilename(file.originalname)).toLowerCase();
        const isPdf = ext === '.pdf' || (file.mimetype || '').toLowerCase() === 'application/pdf';
        if (!isPdf) {
          cb(new BadRequestException('Можно загрузить только PDF-файл.'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  uploadExecutorRequisitesPdf(@UploadedFile() file: Express.Multer.File) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const filename = path.basename(file.path);
    return {
      fileUrl: `/uploads/contract-document-packages/executor-requisites/${filename}`,
      fileName: decodeMultipartFilename(file.originalname),
    };
  }

  /** QR-код для оплаты исполнителя (карточка на странице «Реквизиты»). */
  @Post('executor-profiles/upload-payment-qr')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(executorRequisitesDir)) {
            fs.mkdirSync(executorRequisitesDir, { recursive: true });
          }
          cb(null, executorRequisitesDir);
        },
        filename: (_req, file, cb) => {
          const ext =
            path.extname(decodeMultipartFilename(file.originalname)).toLowerCase() || '.png';
          const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          cb(null, `executor-payment-qr-${unique}${ext}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(decodeMultipartFilename(file.originalname)).toLowerCase();
        const mime = (file.mimetype || '').toLowerCase();
        const isImage =
          ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) || mime.startsWith('image/');
        if (!isImage) {
          cb(new BadRequestException('Можно загрузить только картинку (PNG, JPG, WebP).'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  uploadExecutorPaymentQr(@UploadedFile() file: Express.Multer.File) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const filename = path.basename(file.path);
    return {
      fileUrl: `/uploads/contract-document-packages/executor-requisites/${filename}`,
      fileName: decodeMultipartFilename(file.originalname),
    };
  }

  @Get('signatory-profiles')
  getGlobalSignatoryProfiles(@Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.getGlobalSignatoryProfiles(kind as ContractDocumentPackageKind);
  }

  @Put('signatory-profiles')
  setGlobalSignatoryProfiles(
    @Body() dto: SetGlobalSignatoryProfilesDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.setGlobalSignatoryProfiles(dto, req.user?.id);
  }

  @Get('repair-settings')
  getRepairSettings() {
    return this.service.getRepairSettings();
  }

  @Put('repair-settings')
  @Roles('SUPER_ADMIN')
  setRepairSettings(@Body() dto: SetRepairContractSettingsDto, @Req() req: RequestWithUser) {
    return this.service.setRepairSettings(dto, req.user?.id);
  }

  @Post('repair-settings/apply-work-period-to-all')
  @Roles('SUPER_ADMIN')
  applyRepairWorkPeriodToAll(@Body() dto: ApplyRepairWorkPeriodToAllDto) {
    return this.service.applyRepairWorkPeriodToAllPackages(dto);
  }

  @Get('work-period-settings')
  getWorkPeriodSettings(@Query('kind') kind: string) {
    const allowed = new Set<string>(Object.values(ContractDocumentPackageKind));
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите корректный query-параметр kind');
    }
    return this.service.getWorkPeriodSettings(kind as ContractDocumentPackageKind);
  }

  @Put('work-period-settings')
  @Roles('SUPER_ADMIN')
  setWorkPeriodSettings(@Body() dto: SetWorkPeriodSettingsByKindDto, @Req() req: RequestWithUser) {
    return this.service.setWorkPeriodSettings(
      dto.kind,
      { defaultWorkPeriodDays: dto.defaultWorkPeriodDays },
      req.user?.id,
    );
  }

  @Post('work-period-settings/apply-to-all')
  @Roles('SUPER_ADMIN')
  applyWorkPeriodToAllByKind(@Body() dto: ApplyWorkPeriodToAllByKindDto) {
    return this.service.applyWorkPeriodToAllPackages(dto.kind, {
      workPeriodDays: dto.workPeriodDays,
    });
  }

  @Get('windows-settings')
  getWindowsSettings() {
    return this.service.getWindowsSettings();
  }

  @Put('windows-settings')
  @Roles('SUPER_ADMIN')
  setWindowsSettings(@Body() dto: SetWindowsContractSettingsDto, @Req() req: RequestWithUser) {
    return this.service.setWindowsSettings(dto, req.user?.id);
  }

  @Post('windows-settings/apply-work-period-to-all')
  @Roles('SUPER_ADMIN')
  applyWindowsWorkPeriodToAll(@Body() dto: ApplyRepairWorkPeriodToAllDto) {
    return this.service.applyWindowsWorkPeriodToAllPackages(dto);
  }

  /** Настройки договоров «Двери»: список поставщиков спецификации. */
  @Get('doors-settings')
  getDoorsSettings() {
    return this.service.getDoorsSettings();
  }

  /** Список поставщиков спецификации «Дверей» — только супер-админ. */
  @Put('doors-settings')
  @Roles('SUPER_ADMIN')
  setDoorsSettings(@Body() dto: SetDoorsContractSettingsDto, @Req() req: RequestWithUser) {
    return this.service.setDoorsSettings(dto, req.user?.id);
  }

  /** Весь справочник поставщиков для выбора — только супер-админ. */
  @Get('doors-settings/supplier-options')
  @Roles('SUPER_ADMIN')
  listDoorsSupplierOptions() {
    return this.service.listDoorsSupplierOptions();
  }

  /**
   * Поставщики для колонки «Поставщик» спецификации «Дверей» — всем, у кого есть
   * доступ к договорам. Отдаёт только список, выбранный супер-админом, поэтому
   * не зависит от доступа сотрудника к разделу «Поставщики».
   */
  @Get('doors-settings/specification-suppliers')
  listDoorsSpecificationSuppliers() {
    return this.service.listDoorsSpecificationSuppliers();
  }

  @Get('work-order-markup-settings')
  getWorkOrderMarkupSettings(@Query('kind') kind: string) {
    const allowed = new Set<string>([
      ContractDocumentPackageKind.WINDOWS,
      ContractDocumentPackageKind.DOORS,
      ContractDocumentPackageKind.BLINDS,
      ContractDocumentPackageKind.CEILINGS,
    ]);
    if (!kind || !allowed.has(kind)) {
      throw new BadRequestException('Укажите kind: WINDOWS, DOORS, BLINDS или CEILINGS');
    }
    return this.service.getWorkOrderMarkupSettings(kind as ContractDocumentPackageKind);
  }

  @Put('work-order-markup-settings')
  @Roles('SUPER_ADMIN')
  setWorkOrderMarkupSettings(
    @Body() dto: SetWorkOrderMarkupByKindDto,
    @Req() req: RequestWithUser,
  ) {
    const allowed = new Set<ContractDocumentPackageKind>([
      ContractDocumentPackageKind.WINDOWS,
      ContractDocumentPackageKind.DOORS,
      ContractDocumentPackageKind.BLINDS,
      ContractDocumentPackageKind.CEILINGS,
    ]);
    if (!allowed.has(dto.kind)) {
      throw new BadRequestException('Укажите kind: WINDOWS, DOORS, BLINDS или CEILINGS');
    }
    return this.service.setWorkOrderMarkupSettings(
      dto.kind,
      {
        windowsWorkOrderMarkupPercent: dto.windowsWorkOrderMarkupPercent,
        ...(dto.ceilingsWorkOrderCornerPrice !== undefined
          ? { ceilingsWorkOrderCornerPrice: dto.ceilingsWorkOrderCornerPrice }
          : {}),
        applyFromDate: dto.applyFromDate,
      },
      req.user?.id,
    );
  }

  @Get('repair-work-order-settings')
  getRepairWorkOrderSettings() {
    return this.service.getRepairWorkOrderSettings();
  }

  @Put('repair-work-order-settings')
  @Roles('SUPER_ADMIN')
  setRepairWorkOrderSettings(
    @Body() dto: SetRepairWorkOrderSettingsDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.setRepairWorkOrderSettings(dto, req.user?.id);
  }

  /** Отменяет запланированный период настроек расчётов — только супер-админ. */
  @Delete('calc-settings-history/:periodId')
  @Roles('SUPER_ADMIN')
  deleteScheduledCalcSettingsPeriod(@Param('periodId') periodId: string) {
    return this.service.deleteScheduledCalcSettingsPeriod(periodId);
  }

  /** @deprecated Используйте GET work-order-markup-settings?kind=WINDOWS. */
  @Get('windows-settings/work-order-markup')
  getWindowsWorkOrderMarkupSettings() {
    return this.service.getWindowsWorkOrderMarkupSettings();
  }

  /** @deprecated Используйте PUT work-order-markup-settings. */
  @Put('windows-settings/work-order-markup')
  @Roles('SUPER_ADMIN')
  setWindowsWorkOrderMarkupSettings(
    @Body() dto: SetWindowsWorkOrderMarkupDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.setWindowsWorkOrderMarkupSettings(dto, req.user?.id);
  }

  /**
   * Настройки расчётов конкретного договора: подписанный — на момент подписания, черновик —
   * действующие сейчас. По ним строится форма договора и заказ-наряды.
   */
  @Get(':id/effective-settings')
  getEffectiveSettings(@Param('id') id: string) {
    return this.service.getEffectiveSettings(id);
  }

  @Get(':id/versions')
  listVersions(@Param('id') id: string) {
    return this.service.listVersions(id);
  }

  @Get(':id/versions/:versionId')
  getVersion(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.service.getVersion(id, versionId);
  }

  @Get(':id/payments')
  listPackagePayments(@Param('id') id: string) {
    return this.packagePayments.list(id);
  }

  @Post(':id/payments')
  createPackagePayment(
    @Param('id') id: string,
    @Body() dto: CreateContractDocumentPackagePaymentDto,
    @Req() req: RequestWithUser,
  ) {
    return this.packagePayments.create(id, dto, req.user?.id);
  }

  /** Редактирование проведённой оплаты — только супер-админ (исправление ошибок менеджеров). */
  @Patch(':id/payments/:paymentId')
  @Roles('SUPER_ADMIN')
  updatePackagePayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() dto: UpdateContractDocumentPackagePaymentDto,
  ) {
    return this.packagePayments.update(id, paymentId, dto);
  }

  /** Отмена проведённой оплаты — только супер-админ (исправление ошибок менеджеров). */
  @Delete(':id/payments/:paymentId')
  @Roles('SUPER_ADMIN')
  removePackagePayment(@Param('id') id: string, @Param('paymentId') paymentId: string) {
    return this.packagePayments.remove(id, paymentId);
  }

  @Get(':id/installer-advances')
  listPackageInstallerAdvances(@Param('id') id: string) {
    return this.packageInstallerAdvances.list(id);
  }

  /** Даты самых ранних ведомостей мастеров по договору — запасная дата разряда для старых назначений. */
  @Get(':id/installer-advance-sheet-dates')
  packageInstallerSheetDates(@Param('id') id: string) {
    return this.packageInstallerAdvances.installerSheetDates(id);
  }

  /** Выдача аванса — только супер-админ; остальные только просматривают журнал. */
  @Post(':id/installer-advances')
  @Roles('SUPER_ADMIN')
  createPackageInstallerAdvance(
    @Param('id') id: string,
    @Body() dto: CreateContractDocumentPackageInstallerAdvanceDto,
    @Req() req: RequestWithUser,
  ) {
    return this.packageInstallerAdvances.create(id, dto, req.user?.id);
  }

  /** Изменение аванса — только супер-админ (исправление ошибок). */
  @Patch(':id/installer-advances/:advanceId')
  @Roles('SUPER_ADMIN')
  updatePackageInstallerAdvance(
    @Param('id') id: string,
    @Param('advanceId') advanceId: string,
    @Body() dto: UpdateContractDocumentPackageInstallerAdvanceDto,
  ) {
    return this.packageInstallerAdvances.update(id, advanceId, dto);
  }

  /** Удаление аванса — только супер-админ (исправление ошибок). */
  @Delete(':id/installer-advances/:advanceId')
  @Roles('SUPER_ADMIN')
  removePackageInstallerAdvance(@Param('id') id: string, @Param('advanceId') advanceId: string) {
    return this.packageInstallerAdvances.remove(id, advanceId);
  }

  @Get(':id/payment-invoices')
  listPackagePaymentInvoices(@Param('id') id: string) {
    return this.paymentInvoices.listForPackage(id);
  }

  /**
   * Диагностическая выгрузка договора в JSON (сырые formData/оплаты/монтажи + расчёт
   * статусов конвейера и план-графика ОДПЖ со всеми промежуточными значениями) —
   * только супер-админ, для расследования расхождений статусов между разделами.
   */
  @Get(':id/diagnostic-export')
  @Roles('SUPER_ADMIN')
  exportDiagnostic(@Param('id') id: string) {
    return this.diagnosticExport.export(id);
  }

  @Post(':id/payment-invoices')
  createPackagePaymentInvoice(
    @Param('id') id: string,
    @Body() dto: CreateContractDocumentPaymentInvoiceDto,
    @Req() req: RequestWithUser,
  ) {
    return this.paymentInvoices.create(id, dto, req.user?.id);
  }

  /** Свободный счёт без договора в базе: единая нумерация, реквизиты передаются в теле. */
  @Post('payment-invoices/free')
  createFreePaymentInvoice(@Body() dto: CreateFreePaymentInvoiceDto, @Req() req: RequestWithUser) {
    return this.paymentInvoices.createFree(dto, req.user?.id);
  }

  /**
   * Подписание счёта ПЭП со стороны Подрядчика (Заказчик не подписывает):
   * на загруженный PDF счёта ставится штамп ПЭП, копия сохраняется в uploads.
   * Работает и для свободных счетов (без пакета) — реквизиты из снимка исполнителя.
   */
  @Post('payment-invoices/:invoiceId/sign-ep')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  signPaymentInvoiceEp(
    @Param('invoiceId') invoiceId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { contractorLabel?: string; contractorSignatory?: string },
    @Req() req: RequestWithUser,
  ) {
    return this.paymentInvoiceEp.signWithEp(
      null,
      invoiceId,
      file,
      {
        contractorLabel: body.contractorLabel,
        contractorSignatory: body.contractorSignatory,
      },
      req.user?.id,
    );
  }

  /** Отмена ПЭП счёта: снимает отметку подписания и удаляет подписанную копию PDF. */
  @Delete('payment-invoices/:invoiceId/sign-ep')
  cancelPaymentInvoiceEp(@Param('invoiceId') invoiceId: string) {
    return this.paymentInvoiceEp.cancelEp(invoiceId);
  }

  /** Удаление выставленного счёта в корзину — только супер-админ (исправление ошибок менеджеров). */
  @Delete('payment-invoices/:invoiceId')
  @Roles('SUPER_ADMIN')
  removePaymentInvoice(@Param('invoiceId') invoiceId: string, @Req() req: RequestWithUser) {
    return this.paymentInvoiceEp.remove(invoiceId, req.user?.id);
  }

  @Post(':id/upload-work-start-act-photo')
  @UseInterceptors(actPhotoUploadInterceptor('workStart'))
  async uploadWorkStartActPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const pkg = await this.service.findOne(id);
    if (pkg.kind !== ContractDocumentPackageKind.REPAIR) {
      throw new BadRequestException('Доступно только для пакета «Ремонт»');
    }
    return { imageUrl: uploadedActPhotoUrl('workStart', file.path) };
  }

  @Post(':id/upload-contract-close-act-photo')
  @UseInterceptors(actPhotoUploadInterceptor('contractClose'))
  async uploadContractCloseActPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    // Фото акта при закрытии договора требуется для всех направлений (ремонт, окна и т.д.).
    await this.service.findOne(id);
    return { imageUrl: uploadedActPhotoUrl('contractClose', file.path) };
  }

  /** Фото результатов замера для вкладки «Замер» (любое направление пакета), до 5 фото. */
  @Post(':id/upload-measurement-photo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(packageMeasurementsDir)) {
            fs.mkdirSync(packageMeasurementsDir, { recursive: true });
          }
          cb(null, packageMeasurementsDir);
        },
        filename: (_req, file, cb) => {
          cb(
            null,
            `measurement-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(file.originalname) || '.jpg'}`,
          );
        },
      }),
      limits: { fileSize: 8 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const allowed = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname);
        if (!allowed) {
          cb(new BadRequestException('Допустимы только изображения: jpg, png, webp, gif'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadMeasurementPhoto(@Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const pkg = await this.service.findOne(id);
    if (countPackageMeasurementPhotos(pkg.formData) >= PACKAGE_MEASUREMENT_PHOTOS_MAX) {
      throw new BadRequestException(
        `Можно прикрепить не более ${PACKAGE_MEASUREMENT_PHOTOS_MAX} фото замера`,
      );
    }
    const filename = path.basename(file.path);
    return { imageUrl: `/uploads/contract-document-packages/measurements/${filename}` };
  }

  /** Скрины чеков об оплате от клиентов (QR/банковский перевод), любое направление пакета. */
  @Post(':id/upload-payment-proof-photo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(packagePaymentProofsDir)) {
            fs.mkdirSync(packagePaymentProofsDir, { recursive: true });
          }
          cb(null, packagePaymentProofsDir);
        },
        filename: (_req, file, cb) => {
          cb(
            null,
            `payment-proof-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(file.originalname) || '.jpg'}`,
          );
        },
      }),
      limits: { fileSize: 8 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const allowed = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname);
        if (!allowed) {
          cb(new BadRequestException('Допустимы только изображения: jpg, png, webp, gif'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadPaymentProofPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const pkg = await this.service.findOne(id);
    if (countPackagePaymentProofPhotos(pkg.formData) >= PACKAGE_PAYMENT_PROOF_PHOTOS_MAX) {
      throw new BadRequestException(
        `Можно прикрепить не более ${PACKAGE_PAYMENT_PROOF_PHOTOS_MAX} фото-подтверждений оплат`,
      );
    }
    const filename = path.basename(file.path);
    return { imageUrl: `/uploads/contract-document-packages/payment-proofs/${filename}` };
  }

  /** Картинки с чертежами для вкладки «Чертежи» (только «Потолки»), до 10 файлов. */
  @Post(':id/upload-drawing-photo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(packageDrawingsDir)) {
            fs.mkdirSync(packageDrawingsDir, { recursive: true });
          }
          cb(null, packageDrawingsDir);
        },
        filename: (_req, file, cb) => {
          cb(
            null,
            `drawing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(file.originalname) || '.jpg'}`,
          );
        },
      }),
      limits: { fileSize: 8 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const allowed = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname);
        if (!allowed) {
          cb(new BadRequestException('Допустимы только изображения: jpg, png, webp, gif'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadDrawingPhoto(@Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const pkg = await this.service.findOne(id);
    if (pkg.kind !== ContractDocumentPackageKind.CEILINGS) {
      throw new BadRequestException('Чертежи доступны только для пакета «Потолки»');
    }
    if (countPackageDrawingPhotos(pkg.formData) >= PACKAGE_DRAWING_PHOTOS_MAX) {
      throw new BadRequestException(
        `Можно прикрепить не более ${PACKAGE_DRAWING_PHOTOS_MAX} чертежей`,
      );
    }
    const filename = path.basename(file.path);
    return { imageUrl: `/uploads/contract-document-packages/drawings/${filename}` };
  }

  @Post(':id/upload-windows-specification-file')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(windowsSpecificationsDir)) {
            fs.mkdirSync(windowsSpecificationsDir, { recursive: true });
          }
          cb(null, windowsSpecificationsDir);
        },
        filename: (_req, file, cb) => {
          cb(null, sanitizeWindowsSpecificationStoredFilename(file.originalname));
        },
      }),
      limits: { fileSize: 50 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(decodeMultipartFilename(file.originalname)).toLowerCase();
        if (!ext) {
          cb(
            new BadRequestException(
              'Укажите файл с расширением (например pdf, docx, xlsx, dwg, zip, jpg).',
            ),
            false,
          );
          return;
        }
        if (WINDOWS_SPEC_BLOCKED_EXTENSIONS.test(ext)) {
          cb(
            new BadRequestException(
              'Этот тип файла нельзя загружать. Используйте документы, изображения, архивы или файлы САПР.',
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadWindowsSpecificationFile(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const pkg = await this.service.findOne(id);
    if (
      pkg.kind !== ContractDocumentPackageKind.WINDOWS &&
      pkg.kind !== ContractDocumentPackageKind.DOORS &&
      pkg.kind !== ContractDocumentPackageKind.BLINDS &&
      pkg.kind !== ContractDocumentPackageKind.CEILINGS
    ) {
      throw new BadRequestException(
        'Доступно только для товарных пакетов (Окна, Двери, Жалюзи, Натяжные потолки)',
      );
    }
    if (countPackageSpecificationVersions(pkg.formData) >= PACKAGE_SPECIFICATION_VERSIONS_MAX) {
      throw new BadRequestException(
        `Можно прикрепить не более ${PACKAGE_SPECIFICATION_VERSIONS_MAX} версий файла спецификации. Чтобы добавить новую, удалите одну из предыдущих.`,
      );
    }
    const filename = path.basename(file.path);
    return {
      fileUrl: `/uploads/contract-document-packages/windows-specifications/${filename}`,
      fileName: decodeMultipartFilename(file.originalname),
      mimeType: file.mimetype || null,
      size: file.size ?? null,
    };
  }

  @Post(':id/upload-windows-additional-file')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!fs.existsSync(windowsAdditionalFilesDir)) {
            fs.mkdirSync(windowsAdditionalFilesDir, { recursive: true });
          }
          cb(null, windowsAdditionalFilesDir);
        },
        filename: (_req, file, cb) => {
          cb(null, sanitizeWindowsSpecificationStoredFilename(file.originalname, 'windows-file'));
        },
      }),
      limits: { fileSize: 50 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(decodeMultipartFilename(file.originalname)).toLowerCase();
        if (!ext) {
          cb(
            new BadRequestException(
              'Укажите файл с расширением (например pdf, docx, xlsx, dwg, zip, jpg).',
            ),
            false,
          );
          return;
        }
        if (WINDOWS_SPEC_BLOCKED_EXTENSIONS.test(ext)) {
          cb(
            new BadRequestException(
              'Этот тип файла нельзя загружать. Используйте документы, изображения, архивы или файлы САПР.',
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadWindowsAdditionalFile(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const pkg = await this.service.findOne(id);
    if (pkg.kind !== ContractDocumentPackageKind.WINDOWS) {
      throw new BadRequestException('Доступно только для пакетов направления «Окна»');
    }
    if (countPackageWindowsAdditionalFiles(pkg.formData) >= PACKAGE_WINDOWS_ADDITIONAL_FILES_MAX) {
      throw new BadRequestException(
        `Можно прикрепить не более ${PACKAGE_WINDOWS_ADDITIONAL_FILES_MAX} файлов.`,
      );
    }
    const filename = path.basename(file.path);
    return {
      fileUrl: `/uploads/contract-document-packages/windows-additional-files/${filename}`,
      fileName: decodeMultipartFilename(file.originalname),
      mimeType: file.mimetype || null,
      size: file.size ?? null,
    };
  }

  @Get('payment-invoices/next-number')
  peekPaymentInvoiceNumber() {
    return this.paymentInvoices.peekNextInvoiceNumber();
  }

  /** Корзина выставленных счетов — только супер-админ. */
  @Get('payment-invoices/trash')
  @Roles('SUPER_ADMIN')
  listPaymentInvoicesTrash(
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.paymentInvoiceEp.findTrash({
      search,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /** Число счетов в корзине для бейджа кнопки — только супер-админ. */
  @Get('payment-invoices/trash/count')
  @Roles('SUPER_ADMIN')
  paymentInvoicesTrashCount() {
    return this.paymentInvoiceEp.trashCount();
  }

  @Get('contract-number/preview')
  previewContractNumber(
    @Query('managerUserId') managerUserId: string,
    @Query('surveyorUserId') surveyorUserId: string,
    @Query('officeId') officeId: string,
    @Query('kind') kind: string,
    @Query('numberLetterOverride') numberLetterOverride?: string,
    /** Пакет, для которого открыто поле номера: его номер/резерв не «занят» для себя. */
    @Query('packageId') packageId?: string,
  ) {
    return this.contractNumbering.preview({
      managerUserId,
      surveyorUserId,
      officeId,
      kind: kind as ContractDocumentPackageKind,
      numberLetterOverride,
      excludePackageId: packageId?.trim() || null,
    });
  }

  /** Активные резервы номеров пакета (ручная бронь и бронь сессий ЭП). */
  @Get('contract-number/hold')
  async contractNumberHolds(@Query('packageId') packageId: string) {
    const holds = await this.contractNumbering.listActiveHoldsForPackage(packageId);
    return { holds };
  }

  /** Ручная бронь выбранных в форме номеров за пакетом — на 5 суток. */
  @Post('contract-number/hold')
  async reserveContractNumbers(@Body() dto: ReserveContractNumbersDto) {
    const holds = await this.contractNumbering.manualReserveNumbers(dto);
    return { holds };
  }

  /** Супер-админ: «Снять бронь» — освобождает резервы и номера пакета в реестре. */
  @Post('contract-number/hold/release')
  @Roles('SUPER_ADMIN')
  async releaseContractNumbers(@Body() dto: ReleaseContractNumbersDto) {
    const holds = await this.contractNumbering.releaseContractNumberHolds(dto.packageId);
    return { holds };
  }

  @Post('contract-number/allocate')
  allocateContractNumber(@Body() dto: PreviewContractNumberDto) {
    return this.contractNumbering.allocate(dto);
  }

  @Get('payment-invoices')
  listAllPaymentInvoices(
    @Query('search') search?: string,
    @Query('packageId') packageId?: string,
    @Query('limit') limit?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.paymentInvoices.listAll({
      search,
      packageId,
      limit: limit ? parseInt(limit, 10) : undefined,
      dateFrom,
      dateTo,
    });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateContractDocumentPackageDto,
    @Req() req: RequestWithUser,
  ) {
    // Роль — чтобы разряд мастеров по договору мог менять только супер-админ.
    return this.service.update(id, dto, req.user?.id, req.user?.role);
  }

  /** Супер-админ: отмена подписания договора вне 5-секундного окна хаба. */
  @Post(':id/revert-signing')
  @Roles('SUPER_ADMIN')
  revertSigning(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.service.revertSigning(id, req.user?.id);
  }

  /** Супер-админ: повторное подписание после отмены — с прежней датой заключения и суммами. */
  @Post(':id/re-sign')
  @Roles('SUPER_ADMIN')
  reSign(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.service.reSign(id, req.user?.id);
  }

  /** Супер-админ: отмена подписания доп. соглашения вне 5-секундного окна хаба. */
  @Post(':id/revert-addendum-signing')
  @Roles('SUPER_ADMIN')
  revertAddendumSigning(
    @Param('id') id: string,
    @Body() dto: RevertAddendumSigningDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.revertAddendumSigning(id, dto.ordinal, req.user?.id);
  }

  /** Супер-админ: открыть замену актов договора — по просьбе менеджера (одно разрешение на каждый акт). */
  @Post(':id/act-replacement/unlock')
  @Roles('SUPER_ADMIN')
  unlockActReplacement(
    @Param('id') id: string,
    @Body() dto: ActReplacementActsDto,
    @Req() req: RequestWithUser,
  ) {
    return this.service.unlockActReplacement(id, dto.acts, req.user?.id);
  }

  /** Супер-админ: закрыть неиспользованное разрешение на замену актов. */
  @Post(':id/act-replacement/lock')
  @Roles('SUPER_ADMIN')
  lockActReplacement(@Param('id') id: string, @Body() dto: ActReplacementActsDto) {
    return this.service.lockActReplacement(id, dto.acts);
  }

  /** Замена акта начала работ («Ремонт») — только при открытом супер-админом разрешении. */
  @Post(':id/act-replacement/work-start')
  @UseInterceptors(actPhotoUploadInterceptor('workStart'))
  replaceWorkStartAct(
    @Param('id') id: string,
    @Body() dto: ReplaceContractActDto,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: RequestWithUser,
  ) {
    return this.replaceAct(id, 'workStart', dto, file, req);
  }

  /** Замена акта сдачи-приёмки (любое направление) — только при открытом супер-админом разрешении. */
  @Post(':id/act-replacement/contract-close')
  @UseInterceptors(actPhotoUploadInterceptor('contractClose'))
  replaceContractCloseAct(
    @Param('id') id: string,
    @Body() dto: ReplaceContractActDto,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: RequestWithUser,
  ) {
    return this.replaceAct(id, 'contractClose', dto, file, req);
  }

  @Post(':id/restore')
  restoreFromTrash(@Param('id') id: string) {
    return this.service.restoreFromTrash(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.service.moveToTrash(id, req.user?.id);
  }

  /**
   * К моменту проверки разрешения файл уже сохранён перехватчиком: если акт не
   * заменён (замена не открыта, неверная дата), загруженный файл удаляем.
   */
  private async replaceAct(
    id: string,
    act: ContractActKind,
    dto: ReplaceContractActDto,
    file: Express.Multer.File | undefined,
    req: RequestWithUser,
  ) {
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    try {
      return await this.service.replaceAct(
        id,
        { act, signedAt: dto.signedAt, photoUrl: uploadedActPhotoUrl(act, file.path) },
        { id: req.user?.id, role: req.user?.role },
      );
    } catch (err) {
      fs.unlink(file.path, () => undefined);
      throw err;
    }
  }
}
