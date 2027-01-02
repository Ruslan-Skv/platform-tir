import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { FURNITURE_QUIZ_SLUG, REMONT_QUIZ_SLUG } from '../../../quiz/quiz.types';
import { moscowTodayIso } from '../../../common/utils/effective-periods.helper';
import { CustomersService } from '../../customers/customers.service';
import { CreateCustomerDto } from '../../customers/dto/create-customer.dto';
import { extractPhones, splitPersonName } from '../../crm-import/crm-import-parse';
import { CreateMeasurementDto } from '../../measurements/dto/create-measurement.dto';
import { MeasurementsCrudService } from '../../measurements/measurements-crud.service';
import { ConvertLeadToMeasurementDto } from '../dto/convert-lead-to-measurement.dto';
import { type LeadSource, type UnifiedLeadItem, parseLeadId } from '../lead.types';
import { AdminLeadsFormService } from './admin-leads-form.service';
import { AdminLeadsQuizService } from './admin-leads-quiz.service';

/**
 * Заявка → замер в один клик: карточка клиента (по телефону) и замер с данными заявки,
 * заявка переводится в «В работе» со ссылкой на замер в заметке.
 */
@Injectable()
export class AdminLeadsConvertService {
  constructor(
    private readonly customers: CustomersService,
    private readonly measurements: MeasurementsCrudService,
    private readonly formLeads: AdminLeadsFormService,
    private readonly quizLeads: AdminLeadsQuizService,
  ) {}

  async toMeasurement(
    leadId: string,
    dto: ConvertLeadToMeasurementDto,
    actor: { id: string },
    allowedSources: LeadSource[],
  ) {
    const parsed = parseLeadId(leadId);
    if (!parsed) throw new BadRequestException('Некорректный идентификатор заявки');
    if (!allowedSources.includes(parsed.source)) throw new NotFoundException('Заявка не найдена');
    const lead = await this.fetchLead(parsed.source, parsed.entityId);
    if (!lead) throw new NotFoundException('Заявка не найдена');
    if (!lead.phone) {
      throw new BadRequestException(
        'В заявке нет телефона — замер создаётся только по телефону клиента',
      );
    }
    const phones = extractPhones(lead.phone);
    if (phones.length === 0) throw new BadRequestException(`Телефон не распознан: «${lead.phone}»`);
    const phone = phones[0]!.formatted;

    const customer = await this.findOrCreateCustomer(lead, phone, actor.id);
    const payload = lead.payload as {
      address?: string | null;
      preferredDate?: string | null;
      preferredTime?: string | null;
      comment?: string | null;
    };
    const preferredTime = [payload.preferredDate, payload.preferredTime]
      .filter(Boolean)
      .join(' · ');
    const comments = [
      payload.comment?.trim(),
      `Создан из заявки «${lead.sourceLabel}» от ${lead.createdAt.slice(0, 10).split('-').reverse().join('.')}`,
    ]
      .filter(Boolean)
      .join('\n');

    const created = await this.measurements.create(
      {
        managerId: dto.managerId?.trim() || actor.id,
        receptionDate: dto.receptionDate ?? moscowTodayIso(),
        customerName: lead.name,
        customerPhone: phone,
        customerAddress: payload.address ?? undefined,
        preferredTime: preferredTime || undefined,
        comments: comments || undefined,
        customerId: customer.id,
        ...(dto.directionId?.trim() && { directionId: dto.directionId.trim() }),
      } as CreateMeasurementDto,
      actor.id,
    );

    const note = `→ Замер на ${created.receptionDate.toISOString().slice(0, 10)} (создан из заявки)`;
    const managerNote = lead.managerNote ? `${lead.managerNote}\n${note}` : note;
    await this.updateLead(parsed.source, parsed.entityId, { status: 'in_progress', managerNote });

    return {
      measurementId: created.id,
      customerId: customer.id,
      customerCreated: customer.created,
      measurement: created,
    };
  }

  private async fetchLead(source: LeadSource, entityId: string): Promise<UnifiedLeadItem | null> {
    switch (source) {
      case 'form_measurement':
      case 'form_callback':
      case 'form_director':
      case 'form_quote':
        return this.formLeads.fetchById(source, entityId);
      case 'quiz_mebel':
        return this.quizLeads.fetchById(FURNITURE_QUIZ_SLUG, source, entityId);
      case 'quiz_remont':
        return this.quizLeads.fetchById(REMONT_QUIZ_SLUG, source, entityId);
      default:
        return null;
    }
  }

  private async updateLead(
    source: LeadSource,
    entityId: string,
    dto: { status: string; managerNote: string },
  ) {
    switch (source) {
      case 'form_measurement':
      case 'form_callback':
      case 'form_director':
      case 'form_quote':
        return this.formLeads.updateLead(source, entityId, dto);
      case 'quiz_mebel':
        return this.quizLeads.updateLead(FURNITURE_QUIZ_SLUG, entityId, dto);
      case 'quiz_remont':
        return this.quizLeads.updateLead(REMONT_QUIZ_SLUG, entityId, dto);
      default:
        return null;
    }
  }

  /** Карточка клиента по телефону; нет — создаётся с именем из заявки. */
  private async findOrCreateCustomer(lead: UnifiedLeadItem, phone: string, actorId: string) {
    const matches = await this.customers.findPotentialDuplicates({ phones: [phone] });
    const existing = matches.duplicates[0];
    if (existing) return { id: existing.id, created: false };

    const name = splitPersonName(lead.name);
    const created = await this.customers.create(
      {
        firstName: name.firstName || lead.name,
        lastName: name.lastName || undefined,
        phone,
        phones: [phone],
        email: lead.email ?? undefined,
        source: lead.source.startsWith('quiz') ? 'WEBSITE' : 'PHONE',
        status: 'LEAD',
        notes: `Карточка создана из заявки «${lead.sourceLabel}»`,
        extendedProfile: {
          type: 'PERSON',
          lastName: name.lastName,
          firstName: name.firstName,
          patronymic: name.patronymic ?? '',
          fullName: lead.name,
          ...(typeof lead.payload === 'object' && lead.payload && 'address' in lead.payload
            ? { objectAddresses: [String(lead.payload.address)] }
            : {}),
        },
      } as CreateCustomerDto,
      actorId,
    );
    return { id: created.id, created: true };
  }
}
