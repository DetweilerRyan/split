// The environment variables that tell git which repository to use, whatever folder it runs in. A git
// hook gives them to what it starts, so a tool started from one would work on that repository, not
// on the one it's run in. Node runs this as TypeScript by stripping the types, so use only syntax
// that erases: no enums, namespaces or parameter properties.

/**
 * What `git rev-parse --local-env-vars` lists, in git 2.39.5 and 2.47.3, but for `GIT_CONFIG_COUNT`
 * and `GIT_CONFIG_PARAMETERS`: those hold settings, such as a sandbox's, and name no repository.
 */
const REPOSITORY_VARIABLES = [
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_CONFIG',
  'GIT_DIR',
  'GIT_GRAFT_FILE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_INDEX_FILE',
  // Only git before 2.40 lists it.
  'GIT_INTERNAL_SUPER_PREFIX',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_OBJECT_DIRECTORY',
  'GIT_PREFIX',
  'GIT_REPLACE_REF_BASE',
  'GIT_SHALLOW_FILE',
  'GIT_WORK_TREE',
] as const;

/** `env` without the variables that name a repository, so git finds it by the folder it runs in. */
export function withoutRepository(env: Readonly<NodeJS.ProcessEnv>): NodeJS.ProcessEnv {
  const kept = { ...env };
  for (const name of REPOSITORY_VARIABLES) Reflect.deleteProperty(kept, name);
  return kept;
}
