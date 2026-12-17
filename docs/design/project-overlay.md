# Project overlay

A non-default Score Studio project (File > New project > Blank, for example) changes the
game's rules and plays a battle with them without touching the game's files.

## How

- **Endpoint.** `POST /studio/project-overlay` with `{ projectId, payload }`, handled by
  `tools/studio-project-overlay-routes.mjs`. The browser posts the payload because a project may
  live only in IndexedDB.
- **Output.** Git-ignored `.studio-projects/overlay/<id>/`.
  - `source/` is a copy of the registry's `shadowPrefixes` (`{gameRoot}/`, `engine/modules/`)
    with the project's edits applied.
  - `out/` holds the rebuilt modules at repo-relative paths (`src/content/generated/**`,
    `src/framework/data/**`, the game lock).
  - A build goes to `<id>.next/` and replaces `<id>/` only when it succeeds.
- **Build.** The normal build tools run with `--source-root` and `--out-root`. One resolver
  (`tools/lib/overlayRoots.mjs`, `SourceRootFor(path)`) reads a shadowed path from the copy and
  every other path from the repository. Overlay mode skips the lock, the stray-source sweep, the
  SFX check and the second build pass.
- **Serving.** While `.studio-local/project-overlay.json` names the active project, any URL
  under the registry's `servedPrefixes` that exists in `out/` or `source/` is served from there,
  `no-store`, to loopback requests only. Deleting the active file falls through to the repository.
- **Registry.** `tools/score-studio/projects/overlay/overlay.json` is the one authority:
  `shadowPrefixes`, `servedPrefixes`, `allowedDraftRoots`, `payload` (snapshot field, provider,
  applier), `removals`, `buildSteps`, the endpoint, the body limit and the messages.
  The studio and engine code name no game: paths use the `{gameRoot}` and `{game}` tokens.

## Appliers

A closed map in code, named by `payload[].applier`.

| Applier | Snapshot fields | Does |
|---|---|---|
| `fileDrafts` | `gameContent`, `gameContentBases` | Writes drafted file text into the copy, only under `allowedDraftRoots`; warns when the base text moved. |
| `packCards` | `customCards`, `removedCardIds` | Merges card changes into the copy's card file and variants. |
| `removals` | `removedRecords` | Drops records of each registered kind and scrubs the references the registry lists. |
| `deployLists` | `customDecks`, `loadouts`, `customClasses` | Rewrites the overlay's deploy modules. |

## Safety

- Any write path that resolves outside the overlay folder throws.
- Nothing is written under `games/`, `src/content/generated/` or `src/framework/data/`.
- A removal set that leaves no player character is refused, not built.

## Adding the next overridable thing

One registry entry: a prefix, a draft root, a payload row, a removal kind or a build step.
No new code unless a new applier is needed.
