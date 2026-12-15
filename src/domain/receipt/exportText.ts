import type { Locale } from '@/domain/locale/locale';
import { type Amount, formatRate } from '@/domain/money/amount';
import { formatMoney, fromMinor } from '@/domain/money/currency';
import { type RateDate, rateDateText } from '@/domain/money/rateDate';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

import { computeReceiptMath, type ReceiptMath, splitItemMinor } from './math';
import { type Participant, type RoomSnapshot, shownName } from './roomSnapshot';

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
  // A readable card tip is in each person's total already, so only one that didn't decode is written.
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

/** A participant's line in the summary and a line for each item they share, or none without totals. */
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
      ? `${shownName(participant)}: ${formatMoney(total.converted, math.displayCurrency, locale)} (${fmt(total.total)})`
      : `${shownName(participant)}: ${fmt(total.total)}`,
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
  return lines;
}
