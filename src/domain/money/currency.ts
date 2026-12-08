import { z } from 'zod';
// scripts/iso4217/ generates it from SIX's ISO 4217 lists, and its README says what it holds.
import iso4217 from './iso4217.json' with { type: 'json' };

/**
 * Every code that decodes: SIX's current and historic codes, and any an earlier run listed. A room
 * may hold a code after SIX withdraws it, so no code ever leaves this list.
 */
const KNOWN_CURRENCIES: ReadonlySet<string> = new Set(iso4217.known);

/** The currency of each region a language tag can name or imply, as text, decoded below. */
const REGION_CURRENCY_TEXT: Readonly<Record<string, string>> = {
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

/**
 * Whether `code` is ASCII letters, in any case, naming a current or historic ISO 4217 code: the
 * check `currencyCodeSchema` decodes with. It makes no `CurrencyCode`; only decoding does.
 * `Intl.NumberFormat` alone isn't enough: it accepts any three letters, such as `XYZ`. The list is
 * the app's own, not the runtime's, so every peer decodes the same codes.
 */
export function isValidCurrency(code: unknown): boolean {
  return (
    typeof code === 'string' &&
    // Only ASCII letters, before upper-casing: `ı`, `ß` and `ﬆ` upper-case to ASCII letters.
    !/[^A-Za-z]/.test(code) &&
    KNOWN_CURRENCIES.has(code.toUpperCase())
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
export const defaultCurrencyCode: CurrencyCode = currencyCodeSchema.decode('USD');

/**
 * Whether showing the receipt, kept in `base`, in `code` needs a rate: a currency, and another. A
 * display currency equal to the receipt's is no conversion, as the owner decided on #262.
 */
export function convertsTo(base: CurrencyCode, code: CurrencyCode | null): code is CurrencyCode {
  return code !== null && code !== base;
}

/**
 * The currencies a receipt can be in, for a person to choose from: SIX's current codes, leaving out
 * funds and units with no minor unit, such as gold, the SDR and the testing code.
 */
const OFFERED_CURRENCIES: readonly CurrencyCode[] = iso4217.offered.map((code) =>
  currencyCodeSchema.decode(code),
);

/** The currency of each region a language tag can name or imply. */
const REGION_CURRENCIES: ReadonlyMap<string, CurrencyCode> = new Map(
  Object.entries(REGION_CURRENCY_TEXT).map(([region, code]) => [
    region,
    currencyCodeSchema.decode(code),
  ]),
);

/** The number of minor units of each known code, as the generated list gives it. */
const MINOR_UNITS: ReadonlyMap<string, number> = new Map(Object.entries(iso4217.minorUnits));

/**
 * The number of decimals a currency's amounts have, its minor units, such as JPY 0, USD 2 and KWD
 * 3. It comes from ISO 4217, through the generated list, not from `Intl`, whose answer differs
 * between runtimes, so every peer rounds and splits a room alike.
 */
export function currencyExponent(code: CurrencyCode): number {
  const exponent = MINOR_UNITS.get(code);
  if (exponent === undefined) {
    throw new Error(
      `iso4217.json gives ${code} no minor units. Run scripts/iso4217/iso4217.ts again, as its README says.`,
    );
  }
  return exponent;
}

export function toMinor(amount: number, code: CurrencyCode): number {
  return Math.round(amount * 10 ** currencyExponent(code));
}

export function fromMinor(minor: number, code: CurrencyCode): number {
  return minor / 10 ** currencyExponent(code);
}

/**
 * An amount as it's shown, in the viewer's locale unless `locale` names another, with exactly its
 * currency's decimals, so what's shown is what the split counts.
 */
export function formatMoney(amount: number, code: CurrencyCode, locale?: string): string {
  const decimals = currencyExponent(code);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
}

/**
 * The currency of the region a BCP 47 language tag names or implies, such as `navigator.language`:
 * `en-GB` is GBP, and `fr`, which implies France, is EUR. USD for a region it doesn't know, or a
 * tag that isn't one.
 */
export function localeCurrency(language: string): CurrencyCode {
  try {
    const region = new Intl.Locale(language).maximize().region;
    return (
      (region !== undefined ? REGION_CURRENCIES.get(region) : undefined) ?? defaultCurrencyCode
    );
  } catch {
    return defaultCurrencyCode;
  }
}

/**
 * The current currencies a person can choose for a receipt. A room may hold another code that
 * decodes, such as a historic one a seed named, so a picker shows that too.
 */
export function listCurrencies(): readonly CurrencyCode[] {
  return OFFERED_CURRENCIES;
}

export function currencyLabel(code: CurrencyCode): string {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'currency' }).of(code);
    return name !== undefined && name !== '' && name !== code ? `${code} — ${name}` : code;
  } catch {
    return code;
  }
}
