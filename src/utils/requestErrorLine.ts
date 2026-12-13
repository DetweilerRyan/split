/** Where on the server an error happened: the request and the route that served it. */
export type ErrorRoute = {
  /** The request's path, such as `/orders/42?tab=items`. The line leaves out its query. */
  readonly path: string;
  /** The route's file path, such as `/orders/[order]`. */
  readonly routePath: string;
  /** What the server was doing, such as `render` or `route`. */
  readonly routeType: string;
  /** The request's method, such as `POST`. */
  readonly method: string;
};

/** One error in a logged chain: the error itself, one of its causes, or an error it gathers. */
type LoggedError = {
  readonly name: string;
  readonly message: string;
  readonly stack?: string | undefined;
  /** The errors an `AggregateError` gathers, each with its own causes. */
  readonly errors?: readonly LoggedCause[];
};

type LoggedCause = LoggedError & { readonly causes: readonly LoggedError[] };

/**
 * Whether a value hasn't been logged yet in this line, which it then counts as logged. Only an
 * object can repeat: two equal strings are two values, and each is logged.
 */
type Sighting = (value: unknown) => boolean;

/** A fresh `Sighting`, for one log line. */
function sightings(): Sighting {
  const seen = new Set<unknown>();
  return (value) => {
    if (!isObject(value)) return true;
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  };
}

/**
 * The log line for `error`, which a request threw on the server: one line of JSON with its name,
 * message, stack and digest, each cause it wraps in order, where it happened, and the `details`
 * a route that handles the error knows about the request, such as the IDs it named. It holds the
 * request's path without its query, and no header, which can carry a token. An error it has
 * already logged ends a chain, so a cycle can't loop. It never throws, whatever was thrown.
 */
export function requestErrorLine(
  error: unknown,
  route: ErrorRoute,
  details?: Readonly<Record<string, string>>,
): string {
  const isNew = sightings();
  isNew(error);
  return JSON.stringify({
    ...logged(error, isNew),
    digest: digestOf(error),
    causes: causesOf(error, isNew),
    path: withoutQuery(route.path),
    routePath: route.routePath,
    routeType: route.routeType,
    method: route.method,
    details,
  });
}

/**
 * `value`'s name, message and stack, and the errors it gathers, or, for a thrown value that isn't
 * an error, its type and its text.
 */
function logged(value: unknown, isNew: Sighting): LoggedError {
  if (!isErrorLike(value)) return { name: typeName(value), message: textOf(value) };
  const errors = read(value, 'errors');
  const gathered: readonly unknown[] = Array.isArray(errors) ? errors.filter(isNew) : [];
  const stack = read(value, 'stack');
  return {
    name: textOf(read(value, 'name')),
    message: textOf(read(value, 'message')),
    stack: typeof stack === 'string' ? stack : undefined,
    ...(gathered.length > 0
      ? {
          errors: gathered.map((inner: unknown) => ({
            ...logged(inner, isNew),
            causes: causesOf(inner, isNew),
          })),
        }
      : {}),
  };
}

/**
 * Whether `value` is an error, from this realm or another, such as a VM context's, by its
 * `[object Error]` tag. A value whose tag can't be read isn't one.
 */
function isErrorLike(value: unknown): value is object {
  try {
    return value instanceof Error || Object.prototype.toString.call(value) === '[object Error]';
  } catch {
    return false;
  }
}

function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

/**
 * `value`'s property `key`, or, when reading it throws, as a getter or a proxy can, a note saying
 * so with what it threw.
 */
function read(value: object, key: string): unknown {
  try {
    return Reflect.get(value, key);
  } catch (thrown) {
    return `(reading "${key}" threw: ${textOf(isErrorLike(thrown) ? read(thrown, 'message') : thrown)})`;
  }
}

/** The digest Next.js gives an error, which the browser's copy of it carries too. */
function digestOf(error: unknown): string | undefined {
  if (!isObject(error)) return undefined;
  const digest = read(error, 'digest');
  return digest === undefined ? undefined : textOf(digest);
}

/** The causes `error` wraps, outermost first, up to one already logged or none. */
function causesOf(error: unknown, isNew: Sighting): readonly LoggedError[] {
  const causes: LoggedError[] = [];
  let next = causeOf(error);
  while (next !== undefined && isNew(next)) {
    causes.push(logged(next, isNew));
    next = causeOf(next);
  }
  return causes;
}

function causeOf(error: unknown): unknown {
  return isErrorLike(error) ? read(error, 'cause') : undefined;
}

function typeName(value: unknown): string {
  return value === null ? 'null' : typeof value;
}

/** `path` without its query, which can carry what a form sent. */
function withoutQuery(path: string): string {
  const query = path.indexOf('?');
  return query === -1 ? path : path.slice(0, query);
}

/**
 * `value` as text: a string as it is, an object as JSON, and anything else as `String` writes it.
 * An object JSON can't write, such as one with a cycle or a `bigint`, gives its tag, or, when even
 * that can't be read, its type.
 */
function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!isObject(value)) return String(value);
  try {
    // JSON.stringify gives undefined for an object whose toJSON does, though its type says string.
    const json: unknown = JSON.stringify(value);
    return typeof json === 'string' ? json : Object.prototype.toString.call(value);
  } catch {
    try {
      return Object.prototype.toString.call(value);
    } catch {
      return typeof value;
    }
  }
}
