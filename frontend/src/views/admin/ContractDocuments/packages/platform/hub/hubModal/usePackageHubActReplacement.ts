'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  type ContractActKind,
  type ContractActReplacementGrants,
  type ContractDocumentPackageKind,
  lockContractDocumentPackageActReplacement,
  replaceContractDocumentPackageAct,
  unlockContractDocumentPackageActReplacement,
} from '@/shared/api/admin-contract-document-packages';

import { packageActGenitiveTitle, packageActReplacementGrants } from './actReplacement';

export type UsePackageHubActReplacementOptions = {
  packageId: string;
  packageKind: ContractDocumentPackageKind;
  /** Хаб закрыт — несохранённые выборы (подтверждения, файл замены) сбрасываются. */
  isOpen: boolean;
  /** Записать открытые разрешения из ответа сервера. */
  setGrants: (grants: ContractActReplacementGrants) => void;
  /** Начальная дата в поле замены — дата акта, который заменяют. */
  actDateInput: (act: ContractActKind) => string;
  /** Перезагрузить хаб после замены акта — строго с серверной формой. */
  reloadFromServer: () => Promise<void>;
  onUpdated?: () => void;
  onError: (message: string) => void;
};

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/**
 * Замена актов договора в хабе: подтверждения супер-админа (открыть / закрыть замену)
 * и модалка замены акта. Кто может открыть замену, решает интерфейс (супер-админ),
 * сам доступ проверяет сервер — по разрешению в `actReplacementGrants`.
 */
export function usePackageHubActReplacement({
  packageId,
  packageKind,
  isOpen,
  setGrants,
  actDateInput,
  reloadFromServer,
  onUpdated,
  onError,
}: UsePackageHubActReplacementOptions) {
  const [unlockPendingAct, setUnlockPendingAct] = useState<ContractActKind | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [lockPendingAct, setLockPendingAct] = useState<ContractActKind | null>(null);
  const [lockBusy, setLockBusy] = useState(false);

  const [replaceAct, setReplaceAct] = useState<ContractActKind | null>(null);
  const [replaceDate, setReplaceDate] = useState('');
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceBusy, setReplaceBusy] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [replaceFilePreview, setReplaceFilePreview] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) return;
    setUnlockPendingAct(null);
    setLockPendingAct(null);
    setReplaceAct(null);
    setReplaceDate('');
    setReplaceFile(null);
    setReplaceError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!replaceFile) {
      setReplaceFilePreview(null);
      return;
    }
    const url = URL.createObjectURL(replaceFile);
    setReplaceFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [replaceFile]);

  const confirmUnlock = useCallback(async () => {
    if (!unlockPendingAct) return;
    setUnlockBusy(true);
    try {
      const row = await unlockContractDocumentPackageActReplacement(packageId, [unlockPendingAct]);
      setGrants(packageActReplacementGrants(row.actReplacementGrants));
      setUnlockPendingAct(null);
    } catch (e) {
      setUnlockPendingAct(null);
      onError(errorMessage(e, 'Не удалось открыть замену акта'));
    } finally {
      setUnlockBusy(false);
    }
  }, [packageId, unlockPendingAct, setGrants, onError]);

  const confirmLock = useCallback(async () => {
    if (!lockPendingAct) return;
    setLockBusy(true);
    try {
      const row = await lockContractDocumentPackageActReplacement(packageId, [lockPendingAct]);
      setGrants(packageActReplacementGrants(row.actReplacementGrants));
      setLockPendingAct(null);
    } catch (e) {
      setLockPendingAct(null);
      onError(errorMessage(e, 'Не удалось закрыть замену акта'));
    } finally {
      setLockBusy(false);
    }
  }, [packageId, lockPendingAct, setGrants, onError]);

  const openReplaceModal = useCallback(
    (act: ContractActKind) => {
      setReplaceError(null);
      setReplaceDate(actDateInput(act));
      setReplaceFile(null);
      setReplaceAct(act);
    },
    [actDateInput]
  );

  const closeReplaceModal = useCallback(() => {
    setReplaceAct(null);
    setReplaceDate('');
    setReplaceFile(null);
    setReplaceError(null);
  }, []);

  const confirmReplace = useCallback(async () => {
    if (!replaceAct) return;
    if (!replaceDate.trim()) {
      setReplaceError('Укажите дату по акту.');
      return;
    }
    if (!replaceFile) {
      setReplaceError('Прикрепите фотографию верного акта.');
      return;
    }
    setReplaceBusy(true);
    setReplaceError(null);
    try {
      await replaceContractDocumentPackageAct(packageId, replaceAct, {
        signedAt: replaceDate.trim(),
        file: replaceFile,
      });
      closeReplaceModal();
      onUpdated?.();
      await reloadFromServer();
    } catch (e) {
      setReplaceError(errorMessage(e, 'Не удалось заменить акт'));
      // Разрешение могли израсходовать или отозвать, пока открыта модалка, — сверяемся с сервером.
      void reloadFromServer();
    } finally {
      setReplaceBusy(false);
    }
  }, [
    packageId,
    replaceAct,
    replaceDate,
    replaceFile,
    closeReplaceModal,
    onUpdated,
    reloadFromServer,
  ]);

  const unlockConfirmMessage = unlockPendingAct
    ? `Менеджер сможет один раз заменить ${packageActGenitiveTitle(unlockPendingAct, packageKind)} — указать верную дату и прикрепить фото. После замены разрешение закроется.`
    : '';
  const lockConfirmMessage = lockPendingAct
    ? `Открытая замена ${packageActGenitiveTitle(lockPendingAct, packageKind)} закроется. Снова заменить акт можно будет только после того, как супер-админ опять откроет замену.`
    : '';

  return {
    unlockPendingAct,
    requestUnlock: setUnlockPendingAct,
    cancelUnlock: () => setUnlockPendingAct(null),
    unlockBusy,
    confirmUnlock,
    unlockConfirmMessage,
    lockPendingAct,
    requestLock: setLockPendingAct,
    cancelLock: () => setLockPendingAct(null),
    lockBusy,
    confirmLock,
    lockConfirmMessage,
    replaceAct,
    openReplaceModal,
    closeReplaceModal,
    replaceDate,
    setReplaceDate,
    replaceFile,
    setReplaceFile,
    replaceFileInputRef,
    replaceFilePreview,
    replaceBusy,
    replaceError,
    confirmReplace,
    /** Идёт запрос к серверу — хаб и вложенные окна не закрывают, чтобы не потерять контекст. */
    busy: unlockBusy || lockBusy || replaceBusy,
  };
}

export type PackageHubActReplacementState = ReturnType<typeof usePackageHubActReplacement>;
