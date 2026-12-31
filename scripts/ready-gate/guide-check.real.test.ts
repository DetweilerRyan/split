import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { run, throwawayRepository } from './guide-check.testing.ts';
import { codeDiffId } from './guide-check.ts';

const LEDGER = 'first\nsecond\nthird\nfourth\nfifth\nsixth\nseventh\n';

/** A repository whose branch `parcels` changes one line of code since `main`, with that diff's id. */
function branched() {
  const repository = throwawayRepository({ 'src/ledger.ts': LEDGER, 'docs/guide.md': '# Guide\n' });
  repository.git('checkout', '--quiet', '-b', 'parcels');
  repository.commit({ 'src/ledger.ts': LEDGER.replace('fifth', 'FIFTH') });
  const id = codeDiffId(run, repository.cwd, 'main', 'HEAD');
  return { ...repository, id };
}

describe('codeDiffId', () => {
  it('is git’s patch id, 40 hexadecimal digits', () => {
    expect(branched().id).toMatch(/^[0-9a-f]{40}$/);
  });

  it('stays the same after a rebase past a change to a line beside the branch’s own', () => {
    const { cwd, git, commit, id } = branched();
    git('checkout', '--quiet', 'main');
    commit({ 'src/ledger.ts': LEDGER.replace('third', 'THIRD') });
    git('checkout', '--quiet', 'parcels');
    git('rebase', '--quiet', 'main');

    expect(codeDiffId(run, cwd, 'main', 'HEAD')).toBe(id);
  });

  it('stays the same after a commit’s message changes', () => {
    const { cwd, git, id } = branched();
    git('commit', '--quiet', '--amend', '--message', 'Say it another way');

    expect(codeDiffId(run, cwd, 'main', 'HEAD')).toBe(id);
  });

  it('stays the same after a commit that changes only Markdown, in any folder', () => {
    const { cwd, commit, id } = branched();
    commit({
      'docs/guide.md': '# Guide\n\nMore.\n',
      'README.md': 'New\n',
      'src/notes.md': 'New\n',
    });

    expect(codeDiffId(run, cwd, 'main', 'HEAD')).toBe(id);
  });

  it('changes after a commit that changes code', () => {
    const { cwd, commit, id } = branched();
    commit({ 'src/ledger.ts': LEDGER.replace('fifth', 'FIFTH').replace('first', 'FIRST') });

    const after = codeDiffId(run, cwd, 'main', 'HEAD');

    expect(after).toMatch(/^[0-9a-f]{40}$/);
    expect(after).not.toBe(id);
  });

  it('changes after a commit that adds a file that isn’t Markdown', () => {
    const { cwd, commit, id } = branched();
    commit({ 'settings.json': '{}\n' });

    const after = codeDiffId(run, cwd, 'main', 'HEAD');

    expect(after).toMatch(/^[0-9a-f]{40}$/);
    expect(after).not.toBe(id);
  });

  it('is nothing for a branch that changes only Markdown', () => {
    const { cwd, git, commit } = throwawayRepository({ 'src/ledger.ts': LEDGER });
    git('checkout', '--quiet', '-b', 'words');
    commit({ 'docs/guide.md': '# Guide\n' });

    expect(codeDiffId(run, cwd, 'main', 'HEAD')).toBeUndefined();
  });

  it('covers the whole repository from a folder inside it', () => {
    const { cwd, id } = branched();

    expect(codeDiffId(run, join(cwd, 'docs'), 'main', 'HEAD')).toBe(id);
  });

  it('counts only what the branch changed since it left its base', () => {
    const { cwd, git, commit, id } = branched();
    git('checkout', '--quiet', 'main');
    commit({ 'src/till.ts': 'open\n' });

    expect(codeDiffId(run, cwd, 'main', 'parcels')).toBe(id);
  });

  it('stays the same after code is only spaced another way', () => {
    const { cwd, commit, id } = branched();
    commit({ 'src/ledger.ts': LEDGER.replace('fifth', '  FIFTH') });

    expect(codeDiffId(run, cwd, 'main', 'HEAD')).toBe(id);
  });

  it('stays the same when the machine shows more lines around a change', () => {
    const { cwd, git, id } = branched();
    git('config', 'diff.context', '9');

    expect(codeDiffId(run, cwd, 'main', 'HEAD')).toBe(id);
  });

  it('fails with what git said when it doesn’t know the base', () => {
    const { cwd } = branched();

    expect(() => codeDiffId(run, cwd, 'origin/main', 'HEAD')).toThrow(
      `\`git merge-base origin/main HEAD\` failed in "${cwd}": fatal:`,
    );
  });
});
