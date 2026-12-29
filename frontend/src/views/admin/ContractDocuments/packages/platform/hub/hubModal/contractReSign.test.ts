import { canReSignContract, contractReSignConfirmMessage } from './contractReSign';

describe('canReSignContract — кому и когда доступно повторное подписание', () => {
  it('супер-админу — после отмены подписания: договор «В работе», в журнале есть «Подписан»', () => {
    expect(
      canReSignContract({
        isSuperAdmin: true,
        status: 'IN_PROGRESS',
        hasConcludedVersion: true,
      })
    ).toBe(true);
  });

  it('не супер-админу — никогда', () => {
    expect(
      canReSignContract({
        isSuperAdmin: false,
        status: 'IN_PROGRESS',
        hasConcludedVersion: true,
      })
    ).toBe(false);
  });

  it('подписанный или отказной договор повторно не подписывают', () => {
    expect(
      canReSignContract({
        isSuperAdmin: true,
        status: 'CONTRACT_CONCLUDED',
        hasConcludedVersion: true,
      })
    ).toBe(false);
    expect(
      canReSignContract({ isSuperAdmin: true, status: 'REFUSED', hasConcludedVersion: true })
    ).toBe(false);
  });

  it('договор без истории подписания подписывают обычным способом', () => {
    expect(
      canReSignContract({ isSuperAdmin: true, status: 'IN_PROGRESS', hasConcludedVersion: false })
    ).toBe(false);
  });
});

describe('contractReSignConfirmMessage', () => {
  it('называет прежнюю дату заключения и что именно вернётся', () => {
    const message = contractReSignConfirmMessage('25.12.2026');

    expect(message).toContain('с прежней датой заключения (25.12.2026)');
    expect(message).toContain('Правки, внесённые после отмены подписания, сохранятся');
    expect(message).toContain('Подписи ЭП, отозванные при отмене, не восстанавливаются');
  });

  it('без даты в поле — текст остаётся осмысленным', () => {
    expect(contractReSignConfirmMessage('  ')).not.toContain('( )');
  });
});
