/**
 * Normalizes Ugandan phone numbers (e.g. 0783769273, 783769273, 256783769273, +256783769273)
 * into E.164 +256XXXXXXXXX format. Returns null if invalid.
 */
export function normalizeUgandanPhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-().]/g, '');
  let normalized = cleaned;

  if (normalized.startsWith('00256')) {
    normalized = `+256${normalized.slice(5)}`;
  } else if (normalized.startsWith('256')) {
    normalized = `+${normalized}`;
  } else if (/^0\d{9}$/.test(normalized)) {
    normalized = `+256${normalized.slice(1)}`;
  } else if (/^[37]\d{8}$/.test(normalized)) {
    normalized = `+256${normalized}`;
  }

  if (!/^\+256[37]\d{8}$/.test(normalized)) {
    return null;
  }
  return normalized;
}
