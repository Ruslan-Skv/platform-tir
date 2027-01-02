'use client';

import QRCode from 'qrcode';

import { useEffect, useState } from 'react';

/** PNG-dataURL с QR-кодом для otpauth:// URI; null — пока не готов или отрисовать не удалось. */
export function useOtpauthQr(otpauthUri: string | null | undefined): string | null {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDataUrl(null);
    if (!otpauthUri) return undefined;

    QRCode.toDataURL(otpauthUri, { width: 220, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        // QR не нарисовался — пользователь введёт ключ вручную
      });
    return () => {
      cancelled = true;
    };
  }, [otpauthUri]);

  return dataUrl;
}
