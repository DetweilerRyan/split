import type { Participant, RoomSnapshot } from './roomSnapshot';
import { type Amount, formatRate } from '../money/amount';
import { formatMoney, fromMinor } from '../money/currency';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';
import { type RateDate, rateDateText } from '../money/rateDate';
import { computeReceiptMath, type ReceiptMath, splitItemMinor } from './math';
import type { Locale } from '@/domain/locale/locale';

/**
 * An amount as the summary writes it: formatted when it's above 0, its text marked when it didn't
 * decode, and `null` when there's none to write.
 */
function amountText(field: ParsedField<Amount>, format: (amount: number) => string): string | null {
  if (field.kind === 'invalid') return `${field.raw} (can't read this amount)`;
  return field.kind === 'valid' && field.value > 0 ? format(field.value) : null;
}

/** The day a stored rate is from, as the summary writes it, marked when it couldn't be read. */
function rateDayText(rateDate: ParsedField<RateDate>): string {
  const text = rateDateText(rateDate) ?? 'est.';
  return rateDate.kind === 'invalid' ? `${text}, can't read this date` : text;
}

/** The receipt's summary, as text to paste into a chat, with its amounts and rate in `locale`. */
export function buildExportText(snapshot: RoomSnapshot, locale: Locale): string {
  const math = computeReceiptMath(snapshot);
  function fmt(amount: number) {
    return formatMoney(amount, math.currency, locale);
  }
  const lines = [`🧾 ${snapshot.title}`, `💱 Currency: ${math.currency}`];
  if (math.displayCurrency !== null && math.effectiveRate !== null) {
    lines.push(
      `💱 Rate: 1 ${math.currency} = ${formatRate(math.effectiveRate, locale)} ${math.displayCurrency}${math.isEstimatedRate ? ` (${rateDayText(snapshot.rateDate)})` : ''}`,
    );
    const { displayCurrency } = math;
    const bank = amountText(snapshot.bankUsd, (amount) =>
      formatMoney(amount, displayCurrency, locale),
    );
    if (bank !== null) lines.push(`💳 Bank charged: ${bank}`);
  }
  // A readable tax, service charge or card tip is in each person's total already, so only one that
  // didn't decode is written here. Each person's part of tax and service charge is under their name.
  ADDED_CHARGES.forEach(({ field, label }) => {
    const charge = snapshot[field];
    if (charge.kind === 'invalid')
      lines.push(`➕ ${label}: ${charge.raw} (can't read this amount)`);
  });
  const { cardTipEur } = snapshot;
  if (cardTipEur.kind === 'invalid') {
    lines.push(`💳 Card tip: ${cardTipEur.raw} (can't read this amount)`);
  }
  const cashTip = amountText(snapshot.cashTipEur, fmt);
  if (cashTip !== null) lines.push(`💶 Cash tip: ${cashTip}`);

  snapshot.participants.forEach((participant) => {
    lines.push(...personLines(snapshot, math, participant, locale));
  });

  lines.push(`Total: ${fmt(math.grandTotal)}`);
  return lines.join('\n');
}

/** What the receipt adds on top of its items, each with its field and how the summary names it. */
const ADDED_CHARGES = [
  { field: 'tax', label: 'Tax', part: 'taxShare' },
  { field: 'serviceCharge', label: 'Service charge', part: 'serviceChargeShare' },
] as const;

/**
 * A participant's line in the summary, a line for each item they share, and one for their part of
 * the tax and of the service charge, when it isn't 0. None without totals.
 */
function personLines(
  snapshot: RoomSnapshot,
  math: ReceiptMath,
  participant: Participant,
  locale: Locale,
): readonly string[] {
  const total = math.perPerson[participant.id];
  if (total === undefined) return [];
  function fmt(amount: number) {
    return formatMoney(amount, math.currency, locale);
  }
  const lines = [
    total.converted !== null && math.displayCurrency !== null
      ? `${participant.name}: ${formatMoney(total.converted, math.displayCurrency, locale)} (${fmt(total.total)})`
      : `${participant.name}: ${fmt(total.total)}`,
  ];
  snapshot.items.forEach((item, itemIndex) => {
    const shares = splitItemMinor(item, itemIndex, snapshot.participants, math.currency);
    const share = shares.find((each) => each.participant.id === participant.id);
    if (share === undefined) return;
    const amount =
      item.eur.kind === 'invalid'
        ? `${item.eur.raw} (can't read this amount)`
        : fmt(fromMinor(share.minor, math.currency));
    lines.push(`  • ${item.name}: ${amount}${shares.length > 1 ? ` (1/${shares.length})` : ''}`);
  });
  ADDED_CHARGES.forEach(({ label, part }) => {
    if (total[part] !== 0) lines.push(`  • ${label}: ${fmt(total[part])}`);
  });
  return lines;
}
