import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import {
  type PublicSigningSession,
  getPublicSigningSession,
  markPublicSigningViewed,
  signPublicSigningSession,
} from '@/shared/api/contract-documents/admin-contract-document-signing';

import { ContractDocumentSignPageView } from './ContractDocumentSignPageView';

jest.mock('next/navigation', () => ({ useParams: () => ({ token: 'tok-1' }) }));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
jest.mock(
  './ContractDocumentSignPage.module.css',
  () => new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? key : '') })
);
jest.mock('@/shared/api/contract-documents/admin-contract-document-signing', () => ({
  ...jest.requireActual('@/shared/api/contract-documents/admin-contract-document-signing'),
  getPublicSigningSession: jest.fn(),
  markPublicSigningViewed: jest.fn(),
  signPublicSigningSession: jest.fn(),
  rejectPublicSigningSession: jest.fn(),
}));

const getSessionMock = getPublicSigningSession as jest.Mock;
const markViewedMock = markPublicSigningViewed as jest.Mock;
const signMock = signPublicSigningSession as jest.Mock;

function session(patch: Partial<PublicSigningSession> = {}): PublicSigningSession {
  return {
    status: 'VIEWED',
    customerName: 'Иванов Иван',
    contractTitle: 'Договор № 12',
    packageKind: 'REPAIR',
    managerNote: null,
    expiresAt: '2027-01-10T00:00:00.000Z',
    viewedAt: '2027-01-02T00:00:00.000Z',
    signedAt: null,
    rejectedAt: null,
    signedName: null,
    documents: [
      {
        tabId: 'actAcceptance',
        label: 'Акт сдачи-приёмки',
        fileUrl: '/uploads/x/a.pdf',
        fileName: 'a.pdf',
      },
    ],
    stage: 'ACT_ACCEPTANCE',
    photoReport: [
      { fileUrl: '/uploads/photo/signing/a_1_0.jpg', fileName: 'кухня.jpg' },
      { fileUrl: '/uploads/photo/signing/a_1_1.jpg', fileName: 'ванная.jpg' },
    ],
    customerComment: null,
    canSign: true,
    ...patch,
  };
}

async function fillAndSign(comment?: string) {
  fireEvent.change(screen.getByLabelText('ФИО подписанта'), { target: { value: 'Иванов Иван' } });
  fireEvent.change(screen.getByLabelText('Код подтверждения'), { target: { value: '123456' } });
  if (comment != null && screen.queryByLabelText(/Комментарий к приёмке/)) {
    fireEvent.change(screen.getByLabelText(/Комментарий к приёмке/), {
      target: { value: comment },
    });
  }
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Подписать' }));
}

describe('ContractDocumentSignPageView: цифровая приёмка', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getSessionMock.mockResolvedValue(session());
    // Отметка просмотра возвращает ту же сессию, что и загрузка
    markViewedMock.mockImplementation(async () => getSessionMock.mock.results.at(-1)?.value);
  });

  it('показывает фотоотчёт: миниатюры через серверный ресайз, ссылки — на оригинал', async () => {
    render(<ContractDocumentSignPageView />);
    const section = await screen.findByRole('region', { name: 'Фотоотчёт' });
    const images = section.querySelectorAll('img');
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('src', '/uploads/photo/signing/a_1_0.jpg?w=640');
    expect(images[0]).toHaveAttribute('alt', 'кухня.jpg');
    expect(images[0]!.closest('a')).toHaveAttribute('href', '/uploads/photo/signing/a_1_0.jpg');
    expect(images[1]).toHaveAttribute('alt', 'ванная.jpg');
  });

  it('без фотоотчёта раздела нет', async () => {
    getSessionMock.mockResolvedValue(session({ photoReport: [] }));
    render(<ContractDocumentSignPageView />);
    await screen.findByLabelText('ФИО подписанта');
    expect(screen.queryByRole('region', { name: 'Фотоотчёт' })).not.toBeInTheDocument();
  });

  it('к акту сдачи-приёмки — поле комментария; комментарий уходит при подписании и показывается в итоге', async () => {
    signMock.mockResolvedValue(
      session({
        status: 'SIGNED',
        canSign: false,
        signedName: 'Иванов Иван',
        customerComment: 'Плинтус доделать',
      })
    );
    render(<ContractDocumentSignPageView />);
    await screen.findByLabelText(/Комментарий к приёмке/);
    await fillAndSign('  Плинтус доделать ');
    await waitFor(() =>
      expect(signMock).toHaveBeenCalledWith('tok-1', {
        otpCode: '123456',
        signedName: 'Иванов Иван',
        consent: true,
        comment: 'Плинтус доделать',
      })
    );
    expect(await screen.findByText(/Ваш комментарий: Плинтус доделать/)).toBeInTheDocument();
  });

  it('для остальных документов поля комментария нет, в запросе комментария нет', async () => {
    getSessionMock.mockResolvedValue(
      session({
        stage: 'CONTRACT',
        photoReport: [],
        documents: [
          { tabId: 'contract', label: 'Договор', fileUrl: '/uploads/x/c.pdf', fileName: 'c.pdf' },
        ],
      })
    );
    signMock.mockResolvedValue(session({ status: 'SIGNED', canSign: false }));
    render(<ContractDocumentSignPageView />);
    await screen.findByLabelText('ФИО подписанта');
    expect(screen.queryByLabelText(/Комментарий к приёмке/)).not.toBeInTheDocument();
    await fillAndSign('не должно отправиться');
    await waitFor(() => expect(signMock).toHaveBeenCalledTimes(1));
    // Пустой комментарий не уходит: undefined исчезает при JSON.stringify
    expect(signMock.mock.calls[0]![1].comment).toBeUndefined();
  });
});
