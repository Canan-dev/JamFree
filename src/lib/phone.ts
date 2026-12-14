export interface CountryDialOption {
  code: string;
  flag: string;
  label: string;
}

export const COUNTRY_DIAL_CODES: CountryDialOption[] = [
  { code: '+256', flag: '🇺🇬', label: 'Uganda' },
  { code: '+254', flag: '🇰🇪', label: 'Kenya' },
  { code: '+255', flag: '🇹🇿', label: 'Tanzania' },
  { code: '+250', flag: '🇷🇼', label: 'Rwanda' },
  { code: '+234', flag: '🇳🇬', label: 'Nigeria' },
  { code: '+27', flag: '🇿🇦', label: 'South Africa' },
  { code: '+44', flag: '🇬🇧', label: 'United Kingdom' },
  { code: '+1', flag: '🇺🇸', label: 'United States' },
];

/**
 * Formats a dial code and local phone number into strict E.164 format (+[10-15 digits]).
 * Returns '' if the resulting number is invalid.
 */
export function formatE164Phone(dialCode: string, localNumber: string): string {
  const cleaned = localNumber.replace(/[\s\-().]/g, '').trim();
  if (!cleaned) return '';

  const dialDigits = dialCode.replace(/\D/g, '');
  const normalizedDial = dialDigits ? `+${dialDigits}` : '+256';
  if (normalizedDial === '+256') {
    const ug = normalizeUgandanPhone(cleaned);
    if (ug) return ug;
  }

  let e164 = '';
  if (cleaned.startsWith('+')) {
    e164 = `+${cleaned.slice(1).replace(/\D/g, '')}`;
  } else {
    const localDigits = cleaned.replace(/\D/g, '').replace(/^0+/, '');
    if (!localDigits) return '';
    e164 = `${normalizedDial}${localDigits}`;
  }

  if (!/^\+\d{10,15}$/.test(e164)) {
    return '';
  }
  return e164;
}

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
