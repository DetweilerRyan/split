import type { z } from 'zod';

import { receiptSeedSchema } from './receiptSeed';

/**
 * Each issue as `<path> <message>`, the path written as `items[1].id`, with repeats left out. Only
 * the seed's tests use it: the MCP SDK writes the issues an agent reads itself.
 */
export function formatSeedIssues(issues: readonly z.core.$ZodIssue[]): readonly string[] {
  const messages = issues.map((issue) => {
    const path = issue.path.reduce<string>(
      (acc, key) =>
        typeof key === 'number'
          ? `${acc}[${key}]`
          : acc !== ''
            ? `${acc}.${String(key)}`
            : String(key),
      '',
    );
    return `${path} ${issue.message}`;
  });
  return [...new Set(messages)];
}

/** What the schema says is wrong with `value`, as `formatSeedIssues` writes it: none when it decodes. */
export function seedProblems(value: unknown): readonly string[] {
  const result = receiptSeedSchema.safeParse(value);
  return result.success ? [] : formatSeedIssues(result.error.issues);
}
