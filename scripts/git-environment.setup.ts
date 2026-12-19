// A Vitest setup file that keeps inherited `GIT_*` variables from every tooling test, and from what
// a test starts. The tooling tests run git in temporary repositories, finding each by the folder git
// runs in. A git hook gives what it starts its own repository in these, such as `GIT_DIR` and
// `GIT_INDEX_FILE`, which git takes over that folder, so the tests would change the real checkout:
// its HEAD, its index, and the refs and config every worktree shares.
// A test may still set a `GIT_*` variable of its own: this runs before the test file loads.

for (const name of Object.keys(process.env)) {
  if (name.startsWith('GIT_')) Reflect.deleteProperty(process.env, name);
}
