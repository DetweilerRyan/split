---
name: ui-review
description: Show the owner components and their states through a Storybook review. Use when asked to review the UI, or to see components, stories, or their states.
---

<!-- Edited from the `ui-review` text that `storybook` 11.0.3 prints with
`npx storybook skills ui-review`, under the MIT license in ../LICENSE.storybook.
.claude/skills/README.md says how it differs and how to update it. -->

A review is a page in the running Storybook that groups the stories to look at. The owner opens it through the sandbox's published port, as [Viewing them](../../../docs/engineering/stories.md#viewing-them) says.

## Use the running Storybook

- **Run the command first; don't probe a URL.** `review create` and `stories preview` find this repository's dev server themselves. The other commands below need none.
- **Start the dev server only when a command says none is running.** Start `npm run storybook` in the background, wait for it to listen on 6006, then run the command again.
- **Never start a second dev server.** Another worktree's may hold port 6006; wait for it, or ask.
- **Leave the dev server running when you're done,** so the owner can keep browsing.

## Find the stories

```sh
npx storybook tools stories changed   # stories your uncommitted changes affect
npx storybook tools stories find-by-component --componentPaths '["/abs/path/Component.tsx"]'
npx storybook tools docs list --withStoryIds true   # every story id
```

- **Run `stories changed` after your last edit,** in a command of its own, and read its whole output.
- **Pass a file it leaves out to `find-by-component`.** For a shared module with no stories, pass the components that use it.
- **Take story ids only from these commands' output.** Never build an id from a file or export name.
- **Say so when a component has no stories,** or write them with `/write-stories`.

## Create the review

```sh
npx storybook tools review create --input '{
  "title": "Wider seat counter",
  "description": "**SeatCounter** wraps a long label instead of truncating it.",
  "collections": [
    { "title": "Seat counter", "rationale": "The component that changed.", "storyIds": ["<id>", "<id>"] }
  ],
  "changedFiles": ["app/<route>/_<view>/SeatCounter.tsx"]
}'
```

- **Check the stories first against the [user-experience design principles](../../../docs/user-experience/design-principles.md),** and each topic document the [user-experience index](../../../docs/user-experience/README.md) lists whose "Read when" matches. Name in the `description` any principle or rule a story doesn't meet.
- **Group the stories into two to five collections,** from the changed component up to where it shows. One is enough for a single component.
- **Include every story you created,** and list every file you changed in `changedFiles`, stories included.
- **When you only show existing stories,** pass `"changedFiles": []`.
- **When nothing visible changed,** such as a type or a test, say so instead of creating a review.
- **Create a new review after any later edit.** A review shows the stories as they were.
- **End your answer with the three lines the command prints,** unchanged. Tell the owner to publish port 6006 first, as [Viewing them](../../../docs/engineering/stories.md#viewing-them) says.

## Link to one story

`npx storybook tools stories preview --stories '[{"storyId":"<id>"}]'` links to one story. Use it while you iterate, or when the owner asks for one link.
