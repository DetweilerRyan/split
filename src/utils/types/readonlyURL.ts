/**
 * A `URL` that can only be read. A real `URL` instance is assignable to it, but nothing can change
 * it through this type: every property is readonly, and its `searchParams` offer only their
 * reading methods. Take it, rather than `URL`, wherever a function reads a URL it doesn't own.
 */
export type ReadonlyURL = Readonly<Omit<URL, 'searchParams'>> & {
  readonly searchParams: Pick<
    URLSearchParams,
    | 'get'
    | 'getAll'
    | 'has'
    | 'toString'
    | 'size'
    | 'forEach'
    | 'keys'
    | 'values'
    | 'entries'
    | typeof Symbol.iterator
  >;
};
