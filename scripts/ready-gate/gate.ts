// Whether a `gh pr ready` may run: only when the pull request's description records a guide check
// of the code it changes now. README.md beside this file says what the gate does and why.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { resolve } from 'node:path';

import { z } from 'zod';

import { codeDiffId, GUIDE_CHECK, guideCheckLine } from './guide-check.ts';
import type { ReadyCall } from './ready-calls.ts';

/** Runs git or gh with `args` in the folder `cwd`, and gives how it ended and what it printed. */
type ProgramRunner = (
  program: 'git' | 'gh',
  args: readonly string[],
  cwd: string,
  input?: string,
) => { readonly status: number | null; readonly stdout: string; readonly stderr: string };

/** Whether a command may run, and why not when it may not. */
export type Verdict =
  | { readonly kind: 'allowed' }
  | { readonly kind: 'refused'; readonly reason: string };

/** A commit's id, which the gate hands to git as an argument: hexadecimal digits and nothing else. */
const commitIdSchema = z.string().regex(/^[0-9a-f]+$/);

/** What the gate reads of a pull request, as `gh pr view --json` gives it. */
const pullRequestSchema = z
  .object({
    url: z.string(),
    body: z.string(),
    baseRefOid: commitIdSchema,
    headRefOid: commitIdSchema,
  })
  .readonly();
type PullRequest = z.infer<typeof pullRequestSchema>;

const FIELDS = 'url,body,baseRefOid,headRefOid';

/** Where to read how a guide check is run and recorded. */
const HOW = 'docs/delivery/reviewing-work.md#the-guide-check says how.';

/** A word the shell would expand before `gh` saw it, which the gate can't. */
const EXPANDED = /[$`~*?]/;

/**
 * The folder `call` runs in, starting from `cwd`, or an error when a `cd` before it names one the
 * shell would have to expand.
 */
function folderOf(call: ReadyCall, cwd: string): string {
  const unknown = call.folders.find((folder) => EXPANDED.test(folder) || folder === '-');
  if (unknown !== undefined) {
    throw new Error(
      `It can't tell which folder \`cd "${unknown}"\` moves to. Run \`gh pr ready\` from the branch's worktree, with no \`cd\` before it.`,
    );
  }
  return resolve(cwd, ...call.folders);
}

/** What `text` holds as JSON, or nothing when it isn't JSON, which the schema then refuses. */
function jsonIn(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The pull request `call` names, read with `gh` in `folder`, or an error that says why it couldn't be. */
function pullRequestOf(call: ReadyCall, folder: string, run: ProgramRunner): PullRequest {
  if (call.pullRequest !== undefined && EXPANDED.test(call.pullRequest)) {
    throw new Error(
      `It can't tell which pull request "${call.pullRequest}" names. Name it by its number.`,
    );
  }
  const args = [
    'pr',
    'view',
    ...(call.pullRequest === undefined ? [] : [call.pullRequest]),
    ...(call.repository === undefined ? [] : ['--repo', call.repository]),
    '--json',
    FIELDS,
  ];
  const { status, stdout, stderr } = run('gh', args, folder);
  if (status !== 0) {
    throw new Error(
      `It couldn't read the pull request: \`gh ${args.join(' ')}\` failed in "${folder}": ${stderr.trim()}`,
    );
  }
  const parsed = pullRequestSchema.safeParse(jsonIn(stdout));
  if (!parsed.success) {
    const lacking = parsed.error.issues.map(({ path }) =>
      path.length === 0 ? 'JSON object' : `"${path.join('.')}"`,
    );
    throw new Error(
      `It couldn't read the pull request: \`gh ${args.join(' ')}\` printed no usable ${lacking.join(', ')}.`,
    );
  }
  return parsed.data;
}

/** Whether the repository `folder` is in holds the commit `id`. */
function holds(folder: string, id: string, run: ProgramRunner): boolean {
  return run('git', ['cat-file', '-e', `${id}^{commit}`], folder).status === 0;
}

/** Why `call` may not run, or nothing when it may. An error says the gate couldn't tell. */
function refusal(call: ReadyCall, cwd: string, run: ProgramRunner): string | undefined {
  const folder = folderOf(call, cwd);
  const pullRequest = pullRequestOf(call, folder, run);
  const { url, body, baseRefOid, headRefOid } = pullRequest;
  const missing = [baseRefOid, headRefOid].find((id) => !holds(folder, id, run));
  if (missing !== undefined) {
    return `The checkout in "${folder}" lacks commit "${missing}" of pull request "${url}", so it can't tell what the pull request changes. Run \`git fetch origin ${missing}\`, then mark it ready again.`;
  }
  const id = codeDiffId(run, folder, baseRefOid, headRefOid);
  if (id === undefined || body.includes(guideCheckLine(id))) return undefined;
  const found = body.includes(GUIDE_CHECK)
    ? `Its "${GUIDE_CHECK}" line names another diff: the code changed after that check.`
    : `It has no "${GUIDE_CHECK}" line.`;
  return `The description of pull request "${url}" records no guide check of its code as it is now. ${found} Have the guide reviewer check the branch, then put the last line of its report in the description. ${HOW}`;
}

/**
 * Whether the `gh pr ready` calls of one command line may run, with `cwd` the folder the line
 * starts in. It refuses when it can't tell, such as when `gh` fails: a pull request marked ready
 * tells the owner it was checked.
 */
export function verdict(calls: readonly ReadyCall[], cwd: string, run: ProgramRunner): Verdict {
  for (const call of calls) {
    let reason: string | undefined;
    try {
      reason = refusal(call, cwd, run);
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }
    if (reason !== undefined) {
      return { kind: 'refused', reason: `The ready gate refused \`gh pr ready\`. ${reason}` };
    }
  }
  return { kind: 'allowed' };
}
