// The pure part of the ISO 4217 generator: reads SIX's List One and List Three, and writes the
// module the app decodes currency codes against. iso4217.ts reads and writes the files. The
// README beside it says what the lists hold and which codes the app offers.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

/** One of SIX's lists, read: the day it was published, and its codes. */
export type List<Code> = { readonly published: string; readonly codes: readonly Code[] };

/** A code in List One, and whether the app offers it as a receipt's currency. */
export type CurrentCode = { readonly code: string; readonly offered: boolean };

/** What the generated module holds, and where each code came from. */
export type Generated = {
  /** The module's text. */
  readonly text: string;
  /** Codes neither list holds any more, kept because an earlier run listed them. */
  readonly kept: readonly string[];
  /** Codes the module didn't list before. */
  readonly added: readonly string[];
};

const CODE = /^[A-Z]{3}$/;

/** The day a list says it was published, from its root element's `Pblshd`. */
function published(xml: string, name: string): string {
  const day = /<ISO_4217\s+Pblshd="(\d{4}-\d{2}-\d{2})"/.exec(xml)?.[1];
  if (day === undefined) {
    throw new Error(
      `${name} has no <ISO_4217 Pblshd="YYYY-MM-DD">. Check it's SIX's XML, not an error page.`,
    );
  }
  return day;
}

/** The text of each `<tag>…</tag>` element in `xml`. */
function elements(xml: string, tag: string): readonly string[] {
  return [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(
    (match) => match[1] ?? '',
  );
}

/** The code an entry holds, or undefined for an entry with none, such as Antarctica's. */
function entryCode(entry: string, name: string): string | undefined {
  const code = /<Ccy>([^<]*)<\/Ccy>/.exec(entry)?.[1];
  if (code !== undefined && !CODE.test(code)) {
    throw new Error(`${name} holds the code ${JSON.stringify(code)}, which isn't three letters.`);
  }
  return code;
}

/**
 * Whether a List One entry marks its currency a fund, with `IsFund` on its name. List One writes
 * `"true"`, but SIX also spells it `"WAHR"`, German for true, in its lists, so List One is read
 * with either spelling, and with `"false"` or `"FALSCH"`, in any case. Any other value throws, so a
 * new spelling can't make a fund look offered.
 */
function isFund(entry: string, code: string): boolean {
  const value = /<CcyNm[^>]*\bIsFund="([^"]*)"/.exec(entry)?.[1];
  switch (value?.toLowerCase()) {
    case undefined:
    case 'false':
    case 'falsch':
      return false;
    case 'true':
    case 'wahr':
      return true;
    default:
      throw new Error(
        `List One marks ${code} IsFund="${value}", which is neither true nor false. Check SIX's list, then teach isFund in scripts/iso4217/lists.ts the new value.`,
      );
  }
}

/**
 * Reads List One, SIX's current codes. A code is offered when an entry for it is no fund and
 * has a number of minor units: that leaves out funds such as CLF, and units with no minor unit,
 * such as gold (XAU), the SDR (XDR) and the testing code (XTS).
 */
export function readListOne(xml: string): List<CurrentCode> {
  const entries = elements(xml, 'CcyNtry');
  if (entries.length === 0) throw new Error('List One has no <CcyNtry> entries.');
  const codes = entries.flatMap((entry) => {
    const code = entryCode(entry, 'List One');
    if (code === undefined) return [];
    const fund = isFund(entry, code);
    const minorUnits = /<CcyMnrUnts>\d+<\/CcyMnrUnts>/.test(entry);
    return [{ code, offered: !fund && minorUnits }];
  });
  const offered = new Set(codes.filter((code) => code.offered).map((code) => code.code));
  return {
    published: published(xml, 'List One'),
    codes: [...new Set(codes.map(({ code }) => code))].map((code) => ({
      code,
      offered: offered.has(code),
    })),
  };
}

/** Reads List Three, SIX's historic codes: those withdrawn, such as DEM and BGN. */
export function readListThree(xml: string): List<string> {
  const entries = elements(xml, 'HstrcCcyNtry');
  if (entries.length === 0) throw new Error('List Three has no <HstrcCcyNtry> entries.');
  return {
    published: published(xml, 'List Three'),
    codes: [...new Set(entries.flatMap((entry) => entryCode(entry, 'List Three') ?? []))],
  };
}

/** The codes a module this generator wrote lists as known, or none when there's no module yet. */
export function knownIn(module: string | undefined): readonly string[] {
  if (module === undefined) return [];
  const array = /export const KNOWN_CURRENCIES[^=]*=\s*\[([^\]]*)\]/.exec(module)?.[1];
  if (array === undefined) {
    throw new Error(
      "The current module has no KNOWN_CURRENCIES array, so the codes it knows can't be kept. Restore it from git, then run this again.",
    );
  }
  return [...array.matchAll(/'([A-Z]{3})'/g)].map((match) => match[1] ?? '');
}

/** `codes` as the lines of an array, one quoted code to a line, as oxfmt writes them. */
function arrayLines(codes: readonly string[]): string {
  return codes.map((code) => `  '${code}',\n`).join('');
}

/**
 * The module for List One and List Three. Its known codes are both lists' codes, and every code
 * `previous` knew, so no code a room may hold stops decoding when SIX withdraws it.
 */
export function generate(
  listOne: List<CurrentCode>,
  listThree: List<string>,
  previous: readonly string[],
): Generated {
  const listed = new Set([...listOne.codes.map(({ code }) => code), ...listThree.codes]);
  const kept = previous.filter((code) => !listed.has(code));
  const known = [...new Set([...listed, ...kept])].sort();
  const before = new Set(previous);
  const offered = listOne.codes
    .filter(({ offered: isOffered }) => isOffered)
    .map(({ code }) => code)
    .sort();
  const text = `// Generated by scripts/iso4217/iso4217.ts from SIX's ISO 4217 lists: List One published
// ${listOne.published}, and List Three published ${listThree.published}. Don't edit it by hand.
// scripts/iso4217/README.md says how to generate it again.

/**
 * The currencies a receipt can be in, for a person to choose from: List One's codes, leaving out
 * funds and the units with no minor unit, such as gold, the SDR and the testing code.
 */
export const OFFERED_CURRENCIES: readonly string[] = [
${arrayLines(offered)}];

/**
 * Every code that decodes: List One's, List Three's, and any an earlier run listed. A room may
 * hold a code after SIX withdraws it, so no code ever leaves this list.
 */
export const KNOWN_CURRENCIES: readonly string[] = [
${arrayLines(known)}];
`;
  return { text, kept: [...kept].sort(), added: known.filter((code) => !before.has(code)) };
}
