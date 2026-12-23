import {
  type Collection,
  type Member,
  compareMembers,
  isEntryIn,
  memberAt,
  memberKey,
} from './entry';
import { type Writes, partOf, remembered, together } from './part';
import { type Primitive, type Resolve, addWins, checkedBy } from './value';
import type { Path } from './write';

// A set: members with no order, each text, a number, true or false.

type SetHandle<Of> = {
  /** Puts the member in. */
  readonly add: (member: Of) => Writes | null;
  /** Takes the member out. */
  readonly remove: (member: Of) => Writes | null;
};

type SetSpec<Of extends Member> = {
  readonly member: Primitive<Of, unknown>;
  readonly resolve: Resolve<boolean>;
};

function setOfSpec<Of extends Member>(
  spec: SetSpec<Of>,
): Collection<readonly Of[], SetHandle<Of>, readonly Of[]> {
  const part = {};
  const { member, resolve } = spec;
  /** The write that puts `one` in or takes it out, or null when it isn't one of this set's. */
  function written(path: Path, one: Of, kind: 'add' | 'remove'): Writes | null {
    const checked = checkedBy(member, one);
    return checked === undefined ? null : [{ kind, path: [...path, [memberKey(checked)]] }];
  }
  return {
    ...partOf<readonly Of[], SetHandle<Of>, readonly Of[]>({
      read: (node) =>
        remembered(part, node, () =>
          Object.entries(node?.entries ?? {})
            .flatMap(([key, entry]) => {
              const one = memberAt(key, member);
              // A member holds nothing, so only its own writes of in or out say whether it's in.
              return one !== undefined && isEntryIn({ here: entry.here }, resolve) ? [one] : [];
            })
            // In an order of their own, the same on every copy, however each stores them.
            .toSorted(compareMembers),
        ),
      handle: ({ path, isIn }) => ({
        add: (one) => (isIn ? written(path, one, 'add') : null),
        remove: (one) => (isIn ? written(path, one, 'remove') : null),
      }),
      init: ({ path }, initial) => together(...initial.map((one) => written(path, one, 'add'))),
    }),
    resolve: (pick) => setOfSpec({ ...spec, resolve: pick }),
  };
}

/**
 * Members with no order, each text, a number, true or false. One put in and taken out by phones
 * that hadn't heard each other stays in, unless `.resolve(removeWins)` says otherwise. It shows as
 * a list: false before true, then numbers by size, then text by code units.
 */
export function setOf<Of extends Member>(
  member: Primitive<Of, unknown>,
): Collection<readonly Of[], SetHandle<Of>, readonly Of[]> {
  return setOfSpec({ member, resolve: addWins });
}
