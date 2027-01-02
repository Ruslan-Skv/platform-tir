import { BadRequestException } from '@nestjs/common';
import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import { ContractDocumentNumberingService } from '../contract-document-numbering/contract-document-numbering.service';
import { PrismaService } from '../database/prisma.service';
import { ContractSigningNotifyService } from './contract-signing-notify.service';
import { SigningCompletionService } from './finalize/signing-completion.service';
import { SigningPackageMarkerService } from './signing-package-marker.service';
import { ContractDocumentSigningPublicService } from './signing-public-flow.service';
import { sha256Hex } from './signing-session-dto';
import { SigningStageEffectsService } from './signing-stage-effects.service';

const TOKEN = 'token-1';
const OTP = '123456';
const PHOTO = { fileUrl: '/uploads/photo/signing/a_1_0.jpg', fileName: 'кухня.jpg' };

type Row = {
  id: string;
  packageId: string;
  token: string;
  status: ContractDocumentPackageStatus | 'PENDING' | 'VIEWED' | 'SIGNED';
  customerName: string | null;
  managerNote: string | null;
  documents: unknown[];
  photoReport: unknown;
  customerComment: string | null;
  otpCodeHash: string;
  otpAttempts: number;
  otpExpiresAt: Date;
  expiresAt: Date;
  createdAt: Date;
  viewedAt: Date | null;
  signedAt: Date | null;
  signedName: string | null;
  paymentQrs: unknown;
  package: {
    title: string | null;
    status: ContractDocumentPackageStatus;
    formData: unknown;
  };
};

function row(patch: Partial<Row> = {}): Row {
  const later = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return {
    id: 'sess-1',
    packageId: 'pkg-1',
    token: TOKEN,
    status: 'VIEWED',
    customerName: 'Иванов Иван',
    managerNote: null,
    documents: [{ tabId: 'actAcceptance', label: 'Акт сдачи-приёмки', fileUrl: '/u/a.pdf' }],
    photoReport: [PHOTO, { fileUrl: 'https://evil.example/x.jpg' }],
    customerComment: null,
    otpCodeHash: sha256Hex(OTP),
    otpAttempts: 0,
    otpExpiresAt: later,
    expiresAt: later,
    createdAt: new Date(),
    viewedAt: new Date(),
    signedAt: null,
    signedName: null,
    paymentQrs: [],
    package: {
      title: 'Договор № 12',
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      formData: { kind: ContractDocumentPackageKind.REPAIR },
    },
    ...patch,
  };
}

describe('ContractDocumentSigningPublicService: цифровая приёмка', () => {
  let findUnique: jest.Mock;
  let update: jest.Mock;
  let stored: Row;
  let service: ContractDocumentSigningPublicService;
  let applyActEffects: jest.Mock;
  let onSessionEvent: jest.Mock;

  beforeEach(() => {
    stored = row();
    // После подписания сессия читается уже с записанными полями
    findUnique = jest.fn().mockImplementation(async () => stored);
    update = jest.fn().mockImplementation(async ({ data }) => {
      stored = { ...stored, ...data };
      return stored;
    });
    applyActEffects = jest.fn().mockResolvedValue(undefined);
    onSessionEvent = jest.fn();
    service = new ContractDocumentSigningPublicService(
      {
        contractDocumentSigningSession: {
          findUnique,
          update,
          // Договор подписан по ЭП — хронология «акты после договора» соблюдена
          findMany: jest.fn().mockResolvedValue([{ documents: [{ tabId: 'contract' }] }]),
        },
      } as unknown as PrismaService,
      { releaseHoldsForSession: jest.fn() } as unknown as ContractDocumentNumberingService,
      { onSessionEvent } as unknown as ContractSigningNotifyService,
      { patch: jest.fn().mockResolvedValue(undefined) } as unknown as SigningPackageMarkerService,
      { applyActEffects } as unknown as SigningStageEffectsService,
      {} as SigningCompletionService,
    );
  });

  it('getPublicSession отдаёт этап, фотоотчёт (только свои файлы) и комментарий', async () => {
    stored = row({ customerComment: 'Принято' });
    const session = await service.getPublicSession(TOKEN);
    expect(session.stage).toBe('ACT_ACCEPTANCE');
    expect(session.photoReport).toEqual([PHOTO]);
    expect(session.customerComment).toBe('Принято');
    expect(session.canSign).toBe(true);
  });

  it('sign сохраняет комментарий заказчика и передаёт его в эффекты акта и уведомление', async () => {
    const session = await service.sign(
      TOKEN,
      { otpCode: OTP, signedName: 'Иванов Иван', consent: true, comment: '  Плинтус доделать  ' },
      { ip: '10.0.0.1' },
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      data: expect.objectContaining({ customerComment: 'Плинтус доделать' }),
    });
    expect(applyActEffects).toHaveBeenCalledWith(
      expect.objectContaining({ stage: 'ACT_ACCEPTANCE', sessionId: 'sess-1' }),
    );
    expect(onSessionEvent).toHaveBeenCalledWith(
      'signed',
      expect.objectContaining({ id: 'sess-1' }),
      'Договор № 12',
      expect.objectContaining({ signedName: 'Иванов Иван', customerComment: 'Плинтус доделать' }),
    );
    expect(session.status).toBe('SIGNED');
    expect(session.customerComment).toBe('Плинтус доделать');
  });

  it('без комментария — null; слишком длинный обрезается до 1000 символов', async () => {
    await service.sign(TOKEN, { otpCode: OTP, signedName: 'Иванов Иван', consent: true }, {});
    expect(stored.customerComment).toBeNull();

    stored = row();
    const session = await service.sign(
      TOKEN,
      { otpCode: OTP, signedName: 'Иванов Иван', consent: true, comment: 'x'.repeat(1500) },
      {},
    );
    expect(session.customerComment).toHaveLength(1000);
  });

  it('неверный код — комментарий не сохраняется', async () => {
    await expect(
      service.sign(
        TOKEN,
        { otpCode: '000000', signedName: 'Иванов Иван', consent: true, comment: 'Замечания' },
        {},
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(stored.customerComment).toBeNull();
  });
});
