import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { amountSchema, rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import {
  type ItemId,
  type ParticipantId,
  createParticipantId,
  itemIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '@/domain/receipt/roomSnapshot';

import {
  addItem,
  addPerson,
  deleteItem,
  readItems,
  readPeople,
  removePerson,
  renamePerson,
  setExchange,
  setMeta,
  storedMeta,
  toggleClaim,
} from './roomDocument';

// Phones that each hold a copy of one room, and change it while they hear each other only now and
// then, as phones at a table do. Each property is a rule #401's layout keeps by its shape; each
// fails with the shape it replaced (#401's Evidence), which the property's comment names.

const PHONES = 3;

/** An exchange, as one phone writes it whole: a currency, a rate and its day, or none. */
type Exchange = readonly [currency: string, rate: number, date: string] | null;

/** An exchange as written, with the receipt's currency the writing phone had then. */
type ExchangeWritten = { readonly base: string; readonly exchange: Exchange };

/** What happens on the phones in a room, in turn. */
type Happening =
  | { readonly kind: 'join'; readonly phone: number; readonly name: string }
  | { readonly kind: 'remove'; readonly phone: number; readonly which: number }
  | {
      readonly kind: 'rename';
      readonly phone: number;
      readonly which: number;
      readonly name: string;
    }
  | {
      readonly kind: 'claim';
      readonly phone: number;
      readonly which: number;
      readonly item: number;
    }
  | { readonly kind: 'exchange'; readonly phone: number; readonly exchange: Exchange }
  | { readonly kind: 'rate'; readonly phone: number; readonly rate: number }
  | { readonly kind: 'currency'; readonly phone: number; readonly currency: string }
  | { readonly kind: 'addItem'; readonly phone: number }
  | { readonly kind: 'deleteItem'; readonly phone: number; readonly which: number }
  | { readonly kind: 'hear'; readonly phone: number; readonly from: number };

const phone = fc.nat({ max: PHONES - 1 });
// Few names, in different cases and scripts, so two phones often join with the same one, or with
// the name of someone removed.
const name = fc.constantFrom('Bob', 'bob', 'BOB', 'Ana', 'Zoë', '李');
const rate = fc.constantFrom(0.85, 1.08, 150.5, 2);
const exchange: fc.Arbitrary<Exchange> = fc.oneof(
  fc.constant(null),
  fc.tuple(fc.constantFrom('USD', 'GBP', 'JPY'), rate, fc.constantFrom('2026-12-01', '2026-12-02')),
);
const happening: fc.Arbitrary<Happening> = fc.oneof(
  fc.record({ kind: fc.constant('join' as const), phone, name }),
  fc.record({ kind: fc.constant('remove' as const), phone, which: fc.nat() }),
  fc.record({ kind: fc.constant('rename' as const), phone, which: fc.nat(), name }),
  fc.record({ kind: fc.constant('claim' as const), phone, which: fc.nat(), item: fc.nat() }),
  fc.record({ kind: fc.constant('exchange' as const), phone, exchange }),
  fc.record({ kind: fc.constant('rate' as const), phone, rate }),
  fc.record({ kind: fc.constant('addItem' as const), phone }),
  fc.record({ kind: fc.constant('deleteItem' as const), phone, which: fc.nat() }),
  { arbitrary: fc.record({ kind: fc.constant('hear' as const), phone, from: phone }), weight: 3 },
);
const happenings = fc.array(happening, { maxLength: 40 });
// Only the changes to the exchange, and phones hearing each other, on two of the phones, so they
// often write it at once, one of them changing only the rate.
const twoPhones = fc.nat({ max: 1 });
const exchangeHappenings = fc.array(
  fc.oneof(
    fc.record({ kind: fc.constant('exchange' as const), phone: twoPhones, exchange }),
    fc.record({ kind: fc.constant('rate' as const), phone: twoPhones, rate }),
    fc.record({ kind: fc.constant('hear' as const), phone: twoPhones, from: twoPhones }),
  ),
  { maxLength: 20 },
);
// The same, with the receipt's currency changing too, so one phone often changes it while another
// writes a rate fetched for the one before.
const receiptCurrency = fc.constantFrom('EUR', 'GBP', 'USD');
const currencyHappenings = fc.array(
  fc.oneof(
    fc.record({ kind: fc.constant('exchange' as const), phone: twoPhones, exchange }),
    fc.record({ kind: fc.constant('rate' as const), phone: twoPhones, rate }),
    fc.record({
      kind: fc.constant('currency' as const),
      phone: twoPhones,
      currency: receiptCurrency,
    }),
    fc.record({ kind: fc.constant('hear' as const), phone: twoPhones, from: twoPhones }),
  ),
  { maxLength: 20 },
);

/** What the phones did, to check the room against. */
type Log = {
  /** Each person's id, as each join made it, in no order. */
  readonly joined: readonly ParticipantId[];
  /** Each person's id, as each removal on any phone removed it. */
  readonly removed: readonly ParticipantId[];
  /** Each name each person was given, joining or renamed, on any phone. */
  readonly named: readonly { readonly id: ParticipantId; readonly name: string }[];
  /** Each exchange written, as written, with the receipt's currency it was written from. */
  readonly exchanges: readonly ExchangeWritten[];
  /** Each item's id, as each phone added it. */
  readonly items: readonly ItemId[];
};

/** A room's phones: each its own copy of the room, which starts with one item. */
function phonesOpening(): readonly Y.Doc[] {
  const server = new Y.Doc();
  addItem(server, itemIdSchema.parse('fries'), { name: 'Fries', en: '', eur: amount(4) });
  const opened = Y.encodeStateAsUpdate(server);
  return Array.from({ length: PHONES }, () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, opened);
    return doc;
  });
}

function amount(n: number) {
  return amountSchema(defaultCurrencyCode).decode(n);
}

/** The id the `made`th join makes: random on a real phone, so never the same twice. */
function personId(made: number): ParticipantId {
  const digits = made.toString(16).padStart(12, '0');
  return createParticipantId(() => `00000000-0000-4000-8000-${digits}`);
}

function itemsOf(doc: Y.Doc) {
  const fields = receiptItemFieldsSchema(defaultCurrencyCode);
  return readItems(doc, (stored) => fields.parse(stored), readPeople(doc));
}

/** Has `doc` hear everything `from` holds. */
function hear(doc: Y.Doc, from: Y.Doc): void {
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(from));
}

/** Makes `what` happen on `phones`, and returns `record` with what it did written down. */
function happen(phones: readonly Y.Doc[], what: Happening, record: Log): Log {
  const doc = phones[what.phone];
  if (doc === undefined) throw new Error(`There is no phone ${what.phone}.`);
  const people = readPeople(doc);
  const items = itemsOf(doc);
  switch (what.kind) {
    case 'join': {
      const id = personId(record.joined.length + 1);
      return addPerson(doc, what.name, id) === null
        ? record
        : {
            ...record,
            joined: [...record.joined, id],
            named: [...record.named, { id, name: what.name }],
          };
    }
    case 'remove': {
      const removed = people[what.which % Math.max(people.length, 1)];
      if (removed === undefined) return record;
      removePerson(doc, removed.id);
      return { ...record, removed: [...record.removed, removed.id] };
    }
    case 'rename': {
      const renamed = people[what.which % Math.max(people.length, 1)];
      if (renamed === undefined) return record;
      renamePerson(doc, renamed.id, what.name);
      return { ...record, named: [...record.named, { id: renamed.id, name: what.name }] };
    }
    case 'claim': {
      const person = people[what.which % Math.max(people.length, 1)];
      const item = items[what.item % Math.max(items.length, 1)];
      if (person !== undefined && item !== undefined) toggleClaim(doc, item.id, person.id);
      return record;
    }
    case 'exchange':
      return { ...record, exchanges: [...record.exchanges, writeExchange(doc, what.exchange)] };
    case 'rate': {
      // Changes only the rate, as refreshing it does, keeping the currency and day this phone has.
      const now = exchangeIn(doc);
      if (now === null) return record;
      const changed: Exchange = [now[0], what.rate, now[2]];
      return { ...record, exchanges: [...record.exchanges, writeExchange(doc, changed)] };
    }
    case 'currency': {
      // As the app does: the receipt's currency changes, and the exchange is written again from it,
      // its currency kept and its rate cleared until one is fetched for the new currency.
      const code = currencyCodeSchema.decode(what.currency);
      const shown = exchangeIn(doc);
      doc.transact(() => {
        setMeta(doc, 'currency', code);
        setExchange(
          doc,
          code,
          shown === null ? null : currencyCodeSchema.decode(shown[0]),
          null,
          null,
        );
      });
      return record;
    }
    case 'addItem': {
      // Random on a real phone, so never the same twice.
      const id = itemIdSchema.parse(`item-${record.items.length + 1}`);
      addItem(doc, id, { name: 'Bread', en: '', eur: amount(3) });
      return { ...record, items: [...record.items, id] };
    }
    case 'deleteItem': {
      const item = items[what.which % Math.max(items.length, 1)];
      if (item !== undefined) deleteItem(doc, item.id);
      return record;
    }
    case 'hear': {
      const from = phones[what.from];
      if (from !== undefined) hear(doc, from);
      return record;
    }
  }
}

const noneYet: Log = { joined: [], removed: [], named: [], exchanges: [], items: [] };

/** Has every phone hear every other. */
function settle(phones: readonly Y.Doc[]): void {
  phones.forEach((doc) => phones.forEach((other) => hear(doc, other)));
}

/**
 * Writes `written` on `doc`, from the receipt's currency `doc` has now, as a phone writes a rate it
 * fetched for it, and returns what it wrote.
 */
function writeExchange(doc: Y.Doc, written: Exchange): ExchangeWritten {
  const base = roomMetaSchema.parse(storedMeta(doc)).currency;
  if (written === null) {
    setExchange(doc, base, null, null, null);
  } else {
    const [currency, rate, date] = written;
    setExchange(
      doc,
      base,
      currencyCodeSchema.decode(currency),
      rateSchema.decode(rate),
      // A rate read as none, from another receipt currency, has no date.
      date === '' ? null : rateDateSchema.decode(date),
    );
  }
  return { base: currencyCodeSchema.encode(base), exchange: written };
}

/** The exchange `doc` reads, in the form it was written. */
function exchangeIn(doc: Y.Doc): Exchange {
  const read = roomMetaSchema.parse(storedMeta(doc));
  const date = read.rateDate.kind === 'valid' ? rateDateSchema.encode(read.rateDate.value) : '';
  return read.displayCurrency === null ? null : [read.displayCurrency, read.rate ?? 0, date];
}

/** Runs `what` on fresh phones, then has every phone hear every other. */
function runAndSettle(what: readonly Happening[]) {
  const phones = phonesOpening();
  const record = what.reduce((log, happened) => happen(phones, happened, log), noneYet);
  settle(phones);
  return { phones, record };
}

describe('a room several phones change at once', () => {
  it('reads the same on every phone, once each has heard the others', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { phones } = runAndSettle(what);

        const [first, ...rest] = phones.map((doc) => ({
          people: readPeople(doc),
          items: itemsOf(doc),
          meta: roomMetaSchema.parse(storedMeta(doc)),
        }));
        rest.forEach((read) => expect(read).toStrictEqual(first));
      }),
    );
  });

  // With an order number, as before #401, a person's place came from a number each phone chose,
  // and ties fell back to ids.
  it('never moves someone every phone has heard of, nor changes their colour, whatever comes later', () => {
    fc.assert(
      fc.property(happenings, happenings, (before, after) => {
        const phones = phonesOpening();
        const record = before.reduce((log, happened) => happen(phones, happened, log), noneYet);
        settle(phones);
        const heard = readPeople(phones[0] ?? new Y.Doc()).map(({ id, colorIdx }) => ({
          id,
          colorIdx,
        }));

        after.reduce((log, happened) => happen(phones, happened, log), record);
        settle(phones);

        phones.forEach((doc) => {
          const now = readPeople(doc).map(({ id, colorIdx }) => ({ id, colorIdx }));
          const stayed = heard.filter(({ id }) => now.some((person) => person.id === id));
          expect(now.filter(({ id }) => stayed.some((person) => person.id === id))).toStrictEqual(
            stayed,
          );
        });
      }),
    );
  });

  // With `participants.size % 7` for colour, as before #401, someone joining after a removal took
  // the colour of someone still listed.
  it('gives no two people within seven places of each other in the join order the same colour', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { phones } = runAndSettle(what);

        const doc = phones[0] ?? new Y.Doc();
        const order = doc.getArray('joinOrder').toArray();
        const people = readPeople(doc);
        people.forEach((one) =>
          people.forEach((other) => {
            const apart = Math.abs(order.indexOf(one.id) - order.indexOf(other.id));
            if (one.id !== other.id && apart < 7) expect(one.colorIdx).not.toBe(other.colorIdx);
          }),
        );
      }),
    );
  });

  // With an id made from the name, as before #401, a second "Bob" took the first's id: two joins
  // at once became one person, and someone joining after a removal got the removed person back,
  // with their claims.
  it('lists exactly the people who joined and were not removed, each once, whatever their names', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { phones, record } = runAndSettle(what);

        const kept = record.joined.filter((id) => !record.removed.includes(id));
        phones.forEach((doc) => {
          expect(
            readPeople(doc)
              .map(({ id }) => id)
              .toSorted(),
          ).toStrictEqual(kept.toSorted());
        });
      }),
    );
  });

  // A rename writes over the person's stored name, so it never adds or brings back anyone; their
  // number comes from their place, so it isn't checked here.
  it('shows each person by a name they joined with or were renamed to', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { phones, record } = runAndSettle(what);

        phones.forEach((doc) => {
          readPeople(doc).forEach(({ id, name: shown }) => {
            expect(record.named).toContainEqual({ id, name: shown });
          });
        });
      }),
    );
  });

  it('shows no claim for anyone removed, on any item', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { phones, record } = runAndSettle(what);

        phones.forEach((doc) => {
          itemsOf(doc).forEach((item) => {
            record.removed.forEach((id) => expect(item.claims[id]).toBeUndefined());
          });
        });
      }),
    );
  });

  // With the currency, rate and date under three keys, as before #401, two phones writing at once
  // could leave one phone's currency beside the other's rate.
  it("reads the exchange as one phone wrote it, never one phone's currency with another's rate", () => {
    fc.assert(
      fc.property(exchangeHappenings, (what) => {
        const { phones, record } = runAndSettle(what);

        const asRead = exchangeIn(phones[0] ?? new Y.Doc());
        const written =
          record.exchanges.length === 0 ? [null] : record.exchanges.map(({ exchange }) => exchange);
        expect(written).toContainEqual(asRead);
      }),
    );
  });

  // With the receipt's currency stored apart from the exchange, and no record of which currency the
  // rate is from, as at a3154a6, one phone changing the receipt's currency while another wrote a
  // rate fetched for the one before left that rate beside a currency it wasn't fetched for.
  it("reads a rate only beside the receipt's currency it was written from", () => {
    fc.assert(
      fc.property(currencyHappenings, (what) => {
        const { phones, record } = runAndSettle(what);

        phones.forEach((doc) => {
          const { currency, rate: rateRead } = roomMetaSchema.parse(storedMeta(doc));
          if (rateRead === null) return;
          const writtenFromIt = record.exchanges.filter(
            ({ base, exchange: written }) =>
              base === currencyCodeSchema.encode(currency) &&
              written?.[1] === rateSchema.encode(rateRead),
          );
          expect(writtenFromIt).not.toHaveLength(0);
        });
      }),
    );
  });

  it('lists each item once, in the same order on every phone', () => {
    fc.assert(
      fc.property(happenings, (what) => {
        const { phones } = runAndSettle(what);

        const [first, ...rest] = phones.map((doc) => itemsOf(doc).map(({ id }) => id));
        expect(new Set(first).size).toBe(first?.length);
        rest.forEach((ids) => expect(ids).toStrictEqual(first));
      }),
    );
  });
});
