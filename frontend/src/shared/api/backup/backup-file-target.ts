/**
 * Куда браузер пишет файл копии: папка, выбранная пользователем (File System Access API),
 * или обычное скачивание в папку загрузок. API поддерживают Chromium-браузеры (Chrome, Edge);
 * в типах TypeScript (lib.dom) его нет, поэтому типы описаны здесь.
 */
export interface PickerWritable {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

export interface PickerFileHandle {
  readonly kind: 'file';
  readonly name: string;
  createWritable(options?: { keepExistingData?: boolean }): Promise<PickerWritable>;
}

export interface PickerDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  queryPermission?(descriptor: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<PickerFileHandle>;
}

declare global {
  interface Window {
    showDirectoryPicker?(options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
    }): Promise<PickerDirectoryHandle>;
  }
}

/** К выбранной папке больше нет доступа (разрешение отозвано). */
export class BackupDirectoryAccessError extends Error {
  constructor() {
    super('Нет доступа к выбранной папке. Выберите её заново или скачайте копию в папку загрузок');
    this.name = 'BackupDirectoryAccessError';
  }
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

/** Диалог выбора папки; null — пользователь закрыл его, ничего не выбрав. */
export async function pickBackupDirectory(): Promise<PickerDirectoryHandle | null> {
  if (!window.showDirectoryPicker) return null;
  try {
    return await window.showDirectoryPicker({ id: 'database-backup', mode: 'readwrite' });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return null;
    throw error;
  }
}

/** Право записи в папку подтверждается кликом — запрашивается только если его нет. */
export async function ensureDirectoryWritable(directory: PickerDirectoryHandle): Promise<boolean> {
  const descriptor = { mode: 'readwrite' as const };
  if ((await directory.queryPermission?.(descriptor)) === 'granted') return true;
  return (await directory.requestPermission?.(descriptor)) === 'granted';
}

/** Ошибка открытия файла в выбранной папке — нет права записи. */
export function isDirectoryAccessError(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
  );
}
