# Sandbox kit: reasons and decisions

Why [the sandbox kit README](README.md) says what it does. Read this only when changing or questioning it.

## WebKit's libraries replace some of the image's own builds

- **Why WebKit runs in the sandbox:** the owner's decision on [#405](https://github.com/DetweilerRyan/split/issues/405), on 2026-12-14: "A: Linux WebKit everywhere". Local checks and CI run WebKit alike. It replaced the "Not now" recorded on #402, in [motion testing's sidecar](../../docs/engineering/testing/motion-testing.meta.md#a-webkit-project-for-motion-tests).
- **Why a plain install fails:** on 2026-12-14, `sudo npx playwright install-deps webkit` failed in about 3 seconds and installed nothing. The Docker Hardened Image ships its own builds of cairo, pango and libglvnd, versioned `+dhi0`, which no apt source serves. The packages WebKit needs depend on the builds the sources serve, versioned `+deb13u0+dhi…`. apt reported, for example, that `libegl1 1.7.0-1+deb13u0+dhi1` needs `libglvnd0` of the same version, while the image's `libglvnd0 1.7.0-1+dhi0` was installed. apt counts the image's builds as newer, so it won't replace them on its own.
- **The packages the kit replaces:** `libcairo2`, `libcairo-gobject2`, `libpango-1.0-0`, `libpangoft2-1.0-0`, `libpangocairo-1.0-0`, `libglvnd0`, `libgl1`, `libglx0`, `libegl1`, `libgles2` and `libopengl0`. They're the image's own builds, five of them installed on 2026-12-15, and the packages built from the same sources, which must match their version. A simulated install with them, on 2026-12-14, worked out.
- **Replacing them first, then running `install-deps`,** rather than one `apt-get install` naming every package, keeps Playwright the owner of WebKit's list, as it is of Chromium's.
- **Only while one of them is the image's own build,** found as an installed version that no apt source serves. On another image, or once the image ships the served builds, the step changes nothing.
- **`--allow-downgrades` on that step only:** apt counts the served builds as older, and with `-y` refuses a downgrade without it. On 2026-12-15 the step failed that way, and changed nothing.
- **Reading only binary packages from `apt-cache madison`:** once `apt-get update` had fetched the source indexes, madison also listed the source package's versions, the image's `+dhi0` among them. On 2026-12-15 that hid the image's builds, so the step didn't run, and Playwright's install failed as before.
- **Keeping the machine's changed config files (`--force-confdef`, `--force-confold`):** WebKit's libraries upgrade some of the image's packages to newer served builds. On 2026-12-15 one was `util-linux`, whose `/etc/pam.d/su` the sandbox had changed. dpkg asked whether to keep it, with no one to answer, and left `util-linux` unpacked but not configured, so the rest of WebKit's libraries weren't installed. Keeping the changed file is dpkg's own default answer.
- **What a simulated install showed, on 2026-12-15:** with Playwright's list for Debian 13 and the 11 served builds, 253 new packages, 20 or 21 upgraded, 5 downgraded (`libcairo2`, `libgl1`, `libglvnd0`, `libglx0`, `libpango-1.0-0`) and none removed. Every upgrade was a newer build from `dhi.io`, such as OpenSSL 3.5.10 and util-linux's `+dhi4`. #405's count on 2026-12-14, 222 new and 16 upgraded, predates a refresh of `dhi.io`'s index.
- **Option not taken: WebKit in CI only,** where the job's Playwright image already has it. Local runs, which the definition of done relies on, would differ from CI's. #402 had also declined to change the image's hardened packages for one browser; the owner's choice on #405 settled that.
- **Reopen when:** the image's builds of these packages come to be served, or `install-deps webkit` succeeds without the replacement. Then the step, and this list, can go.

## Changing this document

Update it when the kit's choices change. Its rules live in [the README](README.md).
