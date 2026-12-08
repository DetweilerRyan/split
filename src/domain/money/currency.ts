import { z } from 'zod';
import { KNOWN_CURRENCIES, OFFERED_CURRENCIES } from './iso4217';

export const DEFAULT_CURRENCY = 'USD';

const REGION_CURRENCIES: Readonly<Record<string, string>> = {
  US: 'USD',
  GB: 'GBP',
  JP: 'JPY',
  CH: 'CHF',
  CA: 'CAD',
  AU: 'AUD',
  NZ: 'NZD',
  CN: 'CNY',
  HK: 'HKD',
  SG: 'SGD',
  KR: 'KRW',
  IN: 'INR',
  MX: 'MXN',
  BR: 'BRL',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RO: 'RON',
  TR: 'TRY',
  ZA: 'ZAR',
  AE: 'AED',
  IL: 'ILS',
  TH: 'THB',
  ID: 'IDR',
  MY: 'MYR',
  PH: 'PHP',
  KW: 'KWD',
  BH: 'BHD',
  JO: 'JOD',
  OM: 'OMR',
  TN: 'TND',
  AT: 'EUR',
  BE: 'EUR',
  CY: 'EUR',
  DE: 'EUR',
  EE: 'EUR',
  ES: 'EUR',
  FI: 'EUR',
  FR: 'EUR',
  GR: 'EUR',
  HR: 'EUR',
  IE: 'EUR',
  IT: 'EUR',
  LT: 'EUR',
  LU: 'EUR',
  LV: 'EUR',
  MT: 'EUR',
  NL: 'EUR',
  PT: 'EUR',
  SI: 'EUR',
  SK: 'EUR',
};

/* @crap-allow CRAP 309, complexity 309. A membership test in ISO 4217's 307 codes, which oxCrap
   counts as a branch per code. The codes are SIX's data, generated into iso4217.ts, not rules to
   split; the property tests cover them. Its numbers change when the list does. */
/**
 * Whether `code` is ASCII letters, in any case, naming a current or historic ISO 4217 code.
 * `Intl.NumberFormat` alone isn't enough: it accepts any three letters, such as `XYZ`. The list is
 * the app's own, not the runtime's, so every peer decodes the same codes.
 */
export function isValidCurrency(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    // Only ASCII letters, before upper-casing: `ı`, `ß` and `ﬆ` upper-case to ASCII letters.
    !/[^A-Za-z]/.test(code) &&
    KNOWN_CURRENCIES.includes(code.toUpperCase())
  );
}

const ISO_4217 = 'must be an ISO 4217 currency code';

/**
 * An ISO 4217 currency code, current or historic, as `isValidCurrency` decides, decoded from text
 * in any case to upper case, and encoded as that upper-case text. A currency is chosen from a list,
 * so a field that holds one falls back to a default when it doesn't decode, rather than keeping
 * what was stored.
 */
export const currencyCodeSchema = z.codec(
  z.string().refine(isValidCurrency, { error: ISO_4217 }),
  z
    .string()
    .regex(/^[A-Z]{3}$/, { error: ISO_4217 })
    .refine(isValidCurrency, { error: ISO_4217 })
    .brand<'CurrencyCode'>(),
  { decode: (code) => code.toUpperCase(), encode: (code) => code },
);

/** An upper-case ISO 4217 code that has been checked. Only decoding produces one. */
export type CurrencyCode = z.infer<typeof currencyCodeSchema>;

/** The currency a receipt is in when it names none, or one that doesn't decode. */
export const defaultCurrencyCode: CurrencyCode = currencyCodeSchema.decode(DEFAULT_CURRENCY);

/** Number of minor-unit decimals for a currency (JPY 0, USD 2, KWD 3). */
export function currencyExponent(code: CurrencyCode): number {
  return (
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
    }).resolvedOptions().maximumFractionDigits ?? 2
  );
}

export function toMinor(amount: number, code: CurrencyCode): number {
  return Math.round(amount * 10 ** currencyExponent(code));
}

export function fromMinor(minor: number, code: CurrencyCode): number {
  return minor / 10 ** currencyExponent(code);
}

export function formatMoney(amount: number, code: CurrencyCode, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
  }).format(amount);
}

/**
 * The currency of the region a BCP 47 language tag names or implies, such as `navigator.language`:
 * `en-GB` is GBP, and `fr`, which implies France, is EUR. USD for a region it doesn't know, or a
 * tag that isn't one.
 */
export function localeCurrency(language: string): string {
  try {
    const region = new Intl.Locale(language).maximize().region;
    return (region !== undefined ? REGION_CURRENCIES[region] : undefined) ?? DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

/**
 * The current currencies a person can choose for a receipt. A room may hold another code that
 * decodes, such as a historic one a seed named, so a picker shows that too.
 */
export function listCurrencies(): readonly string[] {
  return OFFERED_CURRENCIES;
}

export function currencyLabel(code: string): string {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'currency' }).of(code);
    return name !== undefined && name !== '' && name !== code ? `${code} — ${name}` : code;
  } catch {
    return code;
  }
}
