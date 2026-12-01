// Runs the check on a project, and says what to print and how to exit.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.
import { type Project, checkedModules } from './modules.ts';
import { problems } from './problems.ts';
import type { Checked } from './rules.ts';

/** What a run prints, line by line, on each stream, and the exit code. */
export type Outcome = {
  readonly status: 0 | 1;
  readonly stdout: readonly string[];
  readonly stderr: readonly string[];
};

/** Checks `project`: 0 and a summary when it passes; 1 and an error per problem when it doesn't. */
export function run(project: Project): Outcome {
  let modules: readonly Checked[];
  try {
    modules = checkedModules(project);
  } catch (error) {
    return {
      status: 1,
      stdout: [],
      stderr: [error instanceof Error ? error.message : String(error)],
    };
  }
  const errors = problems(modules);
  if (errors.length > 0) return { status: 1, stdout: [], stderr: errors };
  return {
    status: 0,
    stdout: [
      `None of the ${modules.length} modules loaded before the Temporal polyfill imports app code.`,
    ],
    stderr: [],
  };
}
