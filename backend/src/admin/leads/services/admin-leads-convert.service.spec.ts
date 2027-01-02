import { BadRequestException, NotFoundException } from '@nestjs/common';

import { AdminLeadsConvertService } from './admin-leads-convert.service';

const lead = {
  id: 'form_measurement:fs-1',
  source: 'form_measurement' as const,
  sourceLabel: 'Запись на замер',
  status: 'new' as const,
  statusEditable: true,
  name: 'Иванов Иван Иванович',
  phone: '+7 (900) 123-45-67',
  email: 'ivan@example.ru',
  preview: 'Адрес: ул. Полярные Зори, 10',
  managerNote: null,
  createdAt: '2026-03-10T08:00:00.000Z',
  updatedAt: '2026-03-10T08:00:00.000Z',
  detailUrl: null,
  payload: {
    type: 'measurement',
    address: 'ул. Полярные Зори, 10',
    preferredDate: '2026-03-12',
    preferredTime: 'после 18:00',
    subject: null,
    comment: 'Позвонить заранее',
    productType: null,
  },
};

function makeService(options: { existingCustomerId?: string } = {}) {
  const customers = {
    findPotentialDuplicates: jest.fn().mockResolvedValue({
      duplicates: options.existingCustomerId ? [{ id: options.existingCustomerId }] : [],
    }),
    create: jest.fn().mockResolvedValue({ id: 'cust-new' }),
  };
  const measurements = {
    create: jest
      .fn()
      .mockResolvedValue({ id: 'meas-1', receptionDate: new Date('2026-03-12T00:00:00.000Z') }),
  };
  const formLeads = {
    fetchById: jest.fn().mockResolvedValue(lead),
    updateLead: jest.fn().mockResolvedValue(lead),
  };
  const quizLeads = { fetchById: jest.fn(), updateLead: jest.fn() };
  const service = new AdminLeadsConvertService(
    customers as never,
    measurements as never,
    formLeads as never,
    quizLeads as never,
  );
  return { service, customers, measurements, formLeads, quizLeads };
}

const allowed = ['form_measurement', 'form_callback'] as const;

describe('AdminLeadsConvertService: заявка → замер', () => {
  it('новый клиент: карточка и замер из данных заявки, заявка — в работе со ссылкой', async () => {
    const { service, customers, measurements, formLeads } = makeService();

    const result = await service.toMeasurement(
      lead.id,
      { receptionDate: '2026-03-12' },
      { id: 'user-1' },
      [...allowed],
    );

    expect(result).toMatchObject({ measurementId: 'meas-1', customerId: 'cust-new' });
    expect(customers.create).toHaveBeenCalledTimes(1);
    expect(customers.create.mock.calls[0]?.[0]).toMatchObject({
      firstName: 'Иван',
      lastName: 'Иванов',
      phone: '+7 900 123-45-67',
      phones: ['+7 900 123-45-67'],
      email: 'ivan@example.ru',
      source: 'PHONE',
      status: 'LEAD',
      extendedProfile: {
        type: 'PERSON',
        fullName: 'Иванов Иван Иванович',
        objectAddresses: ['ул. Полярные Зори, 10'],
      },
    });
    expect(measurements.create).toHaveBeenCalledTimes(1);
    expect(measurements.create.mock.calls[0]?.[0]).toMatchObject({
      managerId: 'user-1',
      receptionDate: '2026-03-12',
      customerName: 'Иванов Иван Иванович',
      customerPhone: '+7 900 123-45-67',
      customerAddress: 'ул. Полярные Зори, 10',
      preferredTime: '2026-03-12 · после 18:00',
      customerId: 'cust-new',
    });
    expect(String(measurements.create.mock.calls[0]?.[0].comments)).toContain('Позвонить заранее');
    expect(String(measurements.create.mock.calls[0]?.[0].comments)).toContain(
      'Создан из заявки «Запись на замер» от 10.03.2026',
    );
    expect(measurements.create.mock.calls[0]?.[1]).toBe('user-1');
    expect(formLeads.updateLead).toHaveBeenCalledWith('form_measurement', 'fs-1', {
      status: 'in_progress',
      managerNote: '→ Замер на 2026-03-12 (создан из заявки)',
    });
  });

  it('клиент найден по телефону — карточка не создаётся', async () => {
    const { service, customers, measurements } = makeService({ existingCustomerId: 'cust-1' });
    const result = await service.toMeasurement(lead.id, {}, { id: 'user-1' }, [...allowed]);
    expect(customers.create).not.toHaveBeenCalled();
    expect(measurements.create.mock.calls[0]?.[0]).toMatchObject({ customerId: 'cust-1' });
    expect(result.customerId).toBe('cust-1');
  });

  it('без телефона заявка не конвертируется', async () => {
    const { service, formLeads } = makeService();
    formLeads.fetchById.mockResolvedValue({ ...lead, phone: null });
    await expect(
      service.toMeasurement(lead.id, {}, { id: 'user-1' }, [...allowed]),
    ).rejects.toThrow(BadRequestException);
  });

  it('источник вне доступа или чужая заявка — 404', async () => {
    const { service } = makeService();
    await expect(
      service.toMeasurement(lead.id, {}, { id: 'user-1' }, ['order'] as never),
    ).rejects.toThrow(NotFoundException);
  });

  it('квиз-заявка: источник карточки — сайт', async () => {
    const { service, formLeads, quizLeads, customers } = makeService();
    void formLeads;
    quizLeads.fetchById.mockResolvedValue({
      ...lead,
      id: 'quiz_remont:q-1',
      source: 'quiz_remont',
      payload: { answers: [] },
    });
    await service.toMeasurement('quiz_remont:q-1', {}, { id: 'user-1' }, ['quiz_remont'] as never);
    expect(customers.create.mock.calls[0]?.[0]).toMatchObject({ source: 'WEBSITE' });
    expect(quizLeads.updateLead).toHaveBeenCalled();
  });
});
