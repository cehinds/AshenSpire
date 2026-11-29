# Score Studio for Windows

`ScoreStudio-Setup.exe` installs Score Studio as a desktop app for the current
user (no administrator prompt) into `%LOCALAPPDATA%\Programs\Score Studio`. It
needs no Node, git or repository checkout. An **Update** button with a
**dev / test / release** channel menu replaces the Studio with the newest build
of the chosen channel and keeps your edits.

Settings and values live in [studioDesktop.json](studioDesktop.json).

## Getting it

- **Download:** `https://github.com/cehinds/AshenSpire/releases/download/studio-<channel>/ScoreStudio-Setup.exe`
  for `dev`, `test` or `release`: the rolling `studio-<channel>` prerelease,
  replaced by every push to that branch (`.github/workflows/score-studio-desktop.yml`).
- **Locally** (Linux or Windows; Node 22, NSIS 3, network for Electron):

  ```
  node desktop/studio/build-snapshot.mjs --channel dev
  node desktop/studio/build-installer.mjs --channel dev
  ```

  Output goes to `build/score-studio-desktop/` (ignored by git).

## Two modes

| Mode | Server root | Save writes to |
|---|---|---|
| **Workspace** (default) | `%APPDATA%\ScoreStudio\workspace` | the workspace; updates never overwrite a file you changed |
| **Repo** | a linked repository checkout | that checkout, exactly like `npm run studio` |

The repo hooks, in the Studio's **Desktop** panel:

- **Link repo folder**: pick an AshenSpire checkout (it must hold every path in
  `repoMarkers`).
- **Mode**: switch between Workspace and Repo; the server restarts on the new root.
- **Copy my edits to repo**: copies every workspace file that differs from the
  snapshot it came from into the linked repo. A repo file that also changed since
  that snapshot is a conflict: it is skipped and listed, never overwritten.

## How it works

- **The app** (`desktop/studio/`, Electron) starts the active root's
  `tools/serve.mjs --host localhost --port <port> --no-open --editor-write` with
  Electron's own Node (`ELECTRON_RUN_AS_NODE=1`), then shows `studioPath`.
  In Workspace mode it first runs `tools/fetch-art.mjs --pack light,common`
  in the workspace when the pinned art is not cached; the Studio opens either way.
- **The snapshot** is the set of repo files the Studio and its server need:
  `snapshot.roots` and `snapshot.rootFiles` from `git ls-files`, minus
  `snapshot.exclude`. `snapshot-files.json` maps each path to its sha256.
- **The workspace** is seeded from the newest snapshot on first run. An update
  merges the new snapshot in per file:
  - unchanged since the old snapshot (hash equals the old list): replaced;
  - missing: added;
  - changed by you: kept, and listed after the update;
  - removed upstream and unchanged by you: deleted.
  Paths under `workspace.ignore` are never touched.

## Updates

The **Desktop** panel shows the installed version, the channel menu and **Update**.

1. **Check** reads `studio-manifest.json` from the channel's release:

   ```json
   {
     "schema": 1,
     "channel": "dev",
     "version": "0.7.5.315",
     "commit": "<40 hex>",
     "builtAt": "2026-11-29T12:00:00Z",
     "shellVersion": 1,
     "snapshot": { "asset": "ScoreStudio-snapshot.tar.gz", "sha256": "<64 hex>", "bytes": 123 }
   }
   ```

   Status is `current` (same commit and channel), `available`, `shell-required`
   (the manifest's `shellVersion` is above the app's: the button opens the
   channel's installer download instead) or `error` (offline, no build yet).
2. **Update** downloads the snapshot archive, checks its size and sha256, unpacks
   it with the system `tar` into `%APPDATA%\ScoreStudio\snapshots\<commit>\`,
   merges it into the workspace, records the channel and commit, and reloads.
   A failed step leaves the running version untouched.

The archive holds `snapshot/` (the files) and `snapshot-files.json`.

## Desktop bridge (preload → Studio page)

The Studio shows its **Desktop** panel only when `window.scoreStudioDesktop`
exists. Every call returns a promise.

| Call | Result |
|---|---|
| `getInfo()` | `{ version, commit, channel, installedChannel, channels: [{ id, label }], mode, repoFolder, workspaceFolder, shellVersion, lastUpdate }`; `channel` is the selected channel, `installedChannel` the one the installed build came from; `lastUpdate` is `{ kept: [path], version, channel }` once after an update (then `null`), so the kept-files note survives the reload |
| `checkForUpdate(channel)` | `{ status, current: { version, commit, channel }, latest: { version, commit, builtAt } \| null, message }` |
| `applyUpdate(channel)` | `{ ok, kept: [path], message }`; on success the window reloads |
| `setChannel(channel)` | `{ ok, channel }` |
| `chooseRepoFolder()` | `{ ok, repoFolder, message }` |
| `setMode(mode)` | `{ ok, mode, message }`; `mode` is `workspace` or `repo`; the window reloads |
| `copyEditsToRepo()` | `{ ok, copied: [path], conflicts: [path], message }` |
| `openFolder(which)` | `{ ok }`; `which` is `workspace` or `repo` |

## Not yet covered

- The `.exe` is unsigned: SmartScreen shows *More info* → *Run anyway*.
- Stock Electron and NSIS icons. x64 only.
