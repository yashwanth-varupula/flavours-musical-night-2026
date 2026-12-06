import QRCode from 'qrcode';

/**
 * Generates a high-contrast QR code data URL containing ONLY the secure,
 * non-guessable verification token (zero personal information).
 */
export async function generateQrDataUrl(
  qrToken: string,
  options?: { dark?: string; light?: string; width?: number }
): Promise<string> {
  return QRCode.toDataURL(qrToken, {
    errorCorrectionLevel: 'H',
    margin: 1,
    width: options?.width ?? 320,
    color: {
      dark: options?.dark ?? '#0A0A0C',
      light: options?.light ?? '#FFFFFF',
    },
  });
}

/**
 * Extracts a raw QR verification token whether scanned directly or pasted as a shareable URL.
 */
export function extractQrToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/ticket\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) {
    return decodeURIComponent(match[1]);
  }
  return trimmed;
}
