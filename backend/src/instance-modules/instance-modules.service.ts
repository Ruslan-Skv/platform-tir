import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  buildEffectiveInstanceModules,
  type EffectiveInstanceModules,
  getInstanceModule,
  INSTANCE_MODULES,
  isPublicPathOfModule,
  isResourceOfModule,
} from '../common/config/instance-modules.config';
import { UpdateInstanceModuleDto } from './dto/update-instance-module.dto';

export interface InstanceModuleItem {
  code: string;
  label: string;
  description: string;
  group: 'direction' | 'tool';
  enabled: boolean;
  updatedAt: Date | null;
  updatedBy: { id: string; firstName: string | null; lastName: string | null } | null;
}

/** Отключённые модули читают и публичные страницы, и проверка доступа к API — кэш короткий. */
const MODULES_CACHE_MS = 5_000;

@Injectable()
export class InstanceModulesService {
  private cache: { disabled: Set<string>; expiresAt: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Коды отключённых модулей; нет строки — модуль включён. */
  async getDisabledCodes(): Promise<ReadonlySet<string>> {
    const cached = this.cache;
    if (cached && cached.expiresAt > Date.now()) return cached.disabled;

    const rows = await this.prisma.instanceModule.findMany({
      where: { enabled: false },
      select: { code: true },
    });
    const disabled = new Set(rows.map((r) => r.code));
    this.cache = { disabled, expiresAt: Date.now() + MODULES_CACHE_MS };
    return disabled;
  }

  async getEffective(): Promise<EffectiveInstanceModules> {
    return buildEffectiveInstanceModules(await this.getDisabledCodes());
  }

  async list(): Promise<InstanceModuleItem[]> {
    const rows = await this.prisma.instanceModule.findMany({
      include: { updatedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    const byCode = new Map(rows.map((row) => [row.code, row]));
    return INSTANCE_MODULES.map((module) => {
      const row = byCode.get(module.code);
      return {
        code: module.code,
        label: module.label,
        description: module.description,
        group: module.group,
        enabled: row ? row.enabled : true,
        updatedAt: row ? row.updatedAt : null,
        updatedBy: row?.updatedBy
          ? {
              id: row.updatedBy.id,
              firstName: row.updatedBy.firstName,
              lastName: row.updatedBy.lastName,
            }
          : null,
      };
    });
  }

  async setEnabled(
    dto: UpdateInstanceModuleDto,
    userId: string | null,
  ): Promise<{ item: InstanceModuleItem; effective: EffectiveInstanceModules }> {
    const module = getInstanceModule(dto.code);
    if (!module) throw new NotFoundException(`Модуль ${dto.code} не найден`);

    const row = await this.prisma.instanceModule.upsert({
      where: { code: dto.code },
      create: { code: dto.code, enabled: dto.enabled, updatedById: userId },
      update: { enabled: dto.enabled, updatedById: userId },
      include: { updatedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    this.cache = null;

    return {
      item: {
        code: module.code,
        label: module.label,
        description: module.description,
        group: module.group,
        enabled: row.enabled,
        updatedAt: row.updatedAt,
        updatedBy: row.updatedBy
          ? {
              id: row.updatedBy.id,
              firstName: row.updatedBy.firstName,
              lastName: row.updatedBy.lastName,
            }
          : null,
      },
      // Состояние после изменения: админка сразу обновляет сайдбар и сбрасывает кэш страниц
      effective: await this.getEffective(),
    };
  }

  /** Ресурс относится к выключенному модулю — доступа к разделу нет. */
  async isResourceDisabled(resourceId: string): Promise<boolean> {
    const disabled = await this.getDisabledCodes();
    return INSTANCE_MODULES.some((m) => disabled.has(m.code) && isResourceOfModule(resourceId, m));
  }

  /** Убирает из списка ресурсы выключенных модулей. */
  async filterDisabledResources(resourceIds: string[]): Promise<string[]> {
    const disabled = await this.getDisabledCodes();
    return resourceIds.filter(
      (id) => !INSTANCE_MODULES.some((m) => disabled.has(m.code) && isResourceOfModule(id, m)),
    );
  }

  /** Публичный путь относится к выключенному модулю (страница должна отдать 404). */
  async isPublicPathDisabled(pathname: string): Promise<boolean> {
    const disabled = await this.getDisabledCodes();
    return INSTANCE_MODULES.some((m) => disabled.has(m.code) && isPublicPathOfModule(pathname, m));
  }
}
