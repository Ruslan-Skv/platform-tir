import type { ContactSalonInfo } from './contacts';
import { formatSalonManagers, formatSalonMode } from './contacts';

describe('formatSalonMode — подпись о способе задания режима', () => {
  const salon = (patch: Partial<ContactSalonInfo>) =>
    formatSalonMode({
      workingHoursMode: 'MANUAL',
      office: null,
      workingHours: null,
      ...patch,
    });

  it('по графику: офис назван или не выбран', () => {
    expect(
      salon({ workingHoursMode: 'OFFICE', office: { id: 'o1', name: 'Офис на Книповича' } })
    ).toBe('по графику офиса «Офис на Книповича»');
    expect(salon({ workingHoursMode: 'OFFICE', office: null })).toBe(
      'по общему режиму из подвала (офис не выбран)'
    );
  });

  it('вручную: строки режима или общее вместо пустых', () => {
    expect(
      salon({ workingHours: { weekdays: 'пн-пт: 10-20', saturday: null, sunday: null } })
    ).toBe('вручную: пн-пт: 10-20');
    expect(salon({ workingHours: { weekdays: null, saturday: null, sunday: null } })).toBe(
      'вручную, строки не заполнены — на сайте общий режим'
    );
  });
});

describe('formatSalonManagers — сотрудники и имена на сайте', () => {
  const manager = (patch: Partial<ContactSalonInfo['managers'][number]>) => ({
    id: 'm1',
    name: 'Иванова Анна',
    phone: null,
    email: null,
    responsibilities: null,
    photoUrl: null,
    sortOrder: 0,
    ...patch,
  });

  it('привязанный — сотрудник с фамилией и имя на сайте; без привязки — как введено', () => {
    expect(
      formatSalonManagers({
        managers: [
          manager({
            displayName: 'Анна',
            employee: {
              id: 'u1',
              firstName: 'Анна',
              lastName: 'Иванова',
              officeName: null,
              workDayTrackingEnabled: true,
            },
          }),
          manager({ id: 'm2', name: 'Пётр', displayName: 'Пётр', employee: null }),
        ],
      })
    ).toBe('Иванова Анна → на сайте «Анна», Пётр (без привязки)');
  });

  it('у сотрудника не заполнены имя и фамилия, публичного имени нет', () => {
    expect(
      formatSalonManagers({
        managers: [
          manager({
            name: '',
            displayName: '',
            employee: {
              id: 'u1',
              firstName: null,
              lastName: null,
              officeName: null,
              workDayTrackingEnabled: false,
            },
          }),
          manager({ id: 'm2', name: '', displayName: '', employee: null }),
        ],
      })
    ).toBe('Сотрудник → на сайте «без имени», без имени (без привязки)');
  });
});
