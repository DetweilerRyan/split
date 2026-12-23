import {
  type AnyPart,
  type HandleOf,
  type Infer,
  type InitialOf,
  type Part,
  core,
  partOf,
  remembered,
  together,
} from './part';
import { entryAt } from './state';
import { nameSchema } from './write';

// A record: a fixed shape of named parts, each of which merges on its own.

/** The named parts of a record. */
export type Parts = Readonly<Record<string, AnyPart>>;

type RecordShown<Of extends Parts> = { readonly [Name in keyof Of]: Infer<Of[Name]> };
type RecordHandle<Of extends Parts> = { readonly [Name in keyof Of]: HandleOf<Of[Name]> };
type RecordInitial<Of extends Parts> = { readonly [Name in keyof Of]?: InitialOf<Of[Name]> };

/**
 * An object with `parts`' names, each holding what `each` makes of its part. The result's type is
 * the caller's to state: no check can tie each name to its own type.
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- `Result` is the caller's statement of the mapped type, which nothing can infer.
function mapped<Result>(parts: Parts, each: (part: AnyPart, name: string) => unknown): Result {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- a mapped type can't be built name by name any other way. record.test.ts checks what callers are given.
  return Object.fromEntries(
    Object.entries(parts).map(([name, part]) => [name, each(part, name)]),
  ) as Result;
}

/**
 * A fixed shape of named parts. It never gains or loses one: only what each holds changes. It
 * throws, where the description is made, for a name no copy would take a write to.
 */
export function recordOf<Of extends Parts>(
  parts: Of,
): Part<RecordShown<Of>, RecordHandle<Of>, RecordInitial<Of>> {
  const unnamed = Object.keys(parts).find((name) => !nameSchema.safeParse(name).success);
  if (unnamed !== undefined) {
    throw new Error(
      `A record's part can't be named ${JSON.stringify(unnamed)}: use up to 40 letters and digits, the first a lower-case letter.`,
    );
  }
  const part = {};
  return partOf({
    read: (node) =>
      remembered(part, node, () =>
        mapped<RecordShown<Of>>(parts, (each, name) => each[core].read(entryAt(node?.parts, name))),
      ),
    handle: ({ path, node, isIn }) =>
      mapped<RecordHandle<Of>>(parts, (each, name) =>
        each[core].handle({ path: [...path, name], node: entryAt(node?.parts, name), isIn }),
      ),
    init: ({ path, node }, initial) =>
      together(
        ...Object.entries(parts).flatMap(([name, each]) => {
          const given: unknown = entryAt(initial, name);
          const seat = { path: [...path, name], node: entryAt(node?.parts, name) };
          return given === undefined ? [] : [each[core].init(seat, given)];
        }),
      ),
  });
}
