// The line that records a guide check in a pull request's description, and the id it carries: one
// that names the code a diff changes. README.md beside this file says what counts as the same diff.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

/** What a program that ran gave back. */
export type Output = {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

/** Runs `program` with `args` in the folder `cwd`, with `input` on its standard input. */
export type ProgramRunner = (
  program: 'git' | 'gh',
  args: readonly string[],
  cwd: string,
  input?: string,
) => Output;

/** The line a description carries for a guide check of the diff `id` names. */
export function guideCheckLine(id: string): string {
  return `Guide check: ${id}`;
}

/** What the start of such a line reads, whichever diff it names. */
export const GUIDE_CHECK = guideCheckLine('').trim();

/** What `git` printed for `args` in `cwd`, or an error that gives what it said when it fails. */
function git(run: ProgramRunner, cwd: string, args: readonly string[], input?: string): string {
  const { status, stdout, stderr } = run('git', args, cwd, input);
  if (status !== 0) {
    throw new Error(`\`git ${args.join(' ')}\` failed in "${cwd}": ${stderr.trim()}`);
  }
  return stdout;
}

/**
 * The id of the code that `head` changes since it left `base`, in the repository `cwd` is in, or
 * nothing when it changes no file but Markdown. It is git's patch id of that diff with no lines of
 * context, so a rebase, a new commit message and a change to a document each leave it as it was.
 */
export function codeDiffId(
  run: ProgramRunner,
  cwd: string,
  base: string,
  head: string,
): string | undefined {
  const from = git(run, cwd, ['merge-base', base, head]).trim();
  const diff = git(run, cwd, [
    'diff',
    '-U0',
    from,
    head,
    '--',
    ':(top)',
    ':(top,exclude,glob)**/*.md',
  ]);
  // git prints the id, then a commit's, or nothing for a diff with nothing in it.
  return /^[0-9a-f]+/.exec(git(run, cwd, ['patch-id', '--stable'], diff))?.[0];
}
