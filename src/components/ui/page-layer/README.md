# `pageLayer`

A component that shows something over the page marks it, so code that watches the page can tell what's over it. [`pageLayer.ts`](pageLayer.ts) has a selector for each marker.

## How to mark a layer

Put one attribute on the layer, and nothing else:

| Marker                     | Put it on                                                                       |
| :------------------------- | :------------------------------------------------------------------------------ |
| `data-page-layer="cover"`  | The part of a layer that hides the page under it, such as a sheet's panel       |
| `data-page-layer="notice"` | A layer that appears without the person's action, such as a toast or a snackbar |

- **Put `cover` only on a layer that keeps people from using the page under it.**
- **Take the layer off the page once it's out of sight.** It counts until then.

## What reads it

- **[`tapGuard`](../tapGuard.readme.md#how-to-use-it)** reads both, to decide which control takes a tap.
- **[`pageRest`](../page-rest/README.md#what-counts-as-at-rest)** reads `cover`, to decide whether the page is at rest.

## Changing this document

The reasons for its design are in [README.meta.md](README.meta.md). Read it only when changing or questioning `pageLayer`.
