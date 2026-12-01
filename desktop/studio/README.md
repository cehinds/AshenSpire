# Score Studio for Windows

`ScoreStudio-Setup.exe` installs Score Studio for the current user in `%LOCALAPPDATA%\Programs\Score Studio`, with no administrator prompt.
It needs no Node, git or repository checkout.
**Help > Check for updates…** installs the newest **dev**, **test** or **release** build and keeps your edits.
Every setting lives in [studioDesktop.json](studioDesktop.json).

## Getting it

- **Download:** `https://github.com/cehinds/AshenSpire/releases/download/studio-<channel>/ScoreStudio-Setup.exe`, where the channel is `dev`, `test` or `release`.
- Every push to that branch replaces the `studio-<channel>` prerelease (`.github/workflows/score-studio-desktop.yml`).
- **Local build** (Node 22, NSIS 3, network): `node desktop/studio/build-installer.mjs --channel dev` rebuilds the snapshot and writes to `build/score-studio-desktop/`.
- `--reuse-snapshot` skips that rebuild only when the existing snapshot matches the channel and commit.

## Modes

| Mode | Studio edits | Save writes to |
|---|---|---|
| **Workspace** (default) | `%APPDATA%\ScoreStudio\workspace` | the workspace |
| **Repo** | a linked checkout | that checkout, like `npm run studio` |

The **Studio** menu holds the repo hooks.

- **Link repo folder…** picks a checkout that holds every path in `repoMarkers`.
- **Mode** switches between Workspace and Repo (after a confirm), and each root keeps its own drafts.
- **Copy edits to repo…** copies every changed or new workspace file into the linked checkout.
- A file that also changed in the checkout is a conflict, which is listed and never overwritten.

## The menu bar and window title

- The native menu bar is built from the Studio's own `tools/score-studio/studio/menuCommands.json` and `studioText/*.json` in the active root (`lib/nativeMenu.js`), so it matches the in-page bar and follows updates.
- The in-page bar is hidden in the app and shown in the browser; `desktopOnly` table entries (Studio, Window and Help menus, standard roles) exist only natively.
- A native item sends its id to the page (`onMenuCommand`), which runs the same handler as the in-page item. Only ids in the table run.
- Which standard roles show (copy, paste, reload, window controls, developer tools) is `desktop.nativeMenu.allowedRoles` in [studioDesktop.json](studioDesktop.json).
- The window title is `desktop.window.titleFormat` with `{version}` filled from the installed build, the game's `<release>.<ordinal>` that `build-snapshot.mjs` writes to the manifest.
- `build-installer.mjs` takes the installer, app and NSIS version from that same manifest value.
- **File > Advanced settings…** opens a modal with the channel, mode, folders, scoring file and auto-save; its rows are in `tools/score-studio/desktopUi.json`.

## How it works

- The app runs the active root's `tools/serve.mjs --editor-write` with Electron's own Node and shows the Studio.
- In Workspace mode it also runs `tools/fetch-art.mjs --pack light,common`, which skips art that is already current.
- The snapshot is `snapshot.roots` and `snapshot.rootFiles`, plus every tracked module they import.
- `snapshot-files.json` lists each snapshot file with its sha256.
- The first run copies the snapshot into the workspace.

An update merges the new snapshot into the workspace file by file.

| Workspace file | Result |
|---|---|
| unchanged since the old snapshot | replaced |
| missing | added |
| changed by you | kept, and listed after the update |
| removed upstream and unchanged | deleted |

Paths under `workspace.ignore` are never touched.
A merge that fails restores every file it changed.

## Updates

- **Check for updates…** opens a modal that shows the installed version, then offers the update.
- **Update** shows a progress bar with the stages Downloading (bytes and %), Verifying and Installing, then **Update ready** with **Restart now** or **Later**.
- A `shell-required` result offers the installer instead: it downloads with a bar, then **Run installer** opens it and quits.
- The stage words are `tools/score-studio/studioText/desktopUpdate.json`; the bar's stage shares are `desktopUi.json`.
- **Check** reads `studio-manifest.json` from the channel's release; [studio-manifest.example.json](studio-manifest.example.json) shows its shape.
- The result is `current`, `available`, `shell-required` (a newer app shell, so the button opens the installer download) or `error`.
- **Update** downloads the archive, checks its size and sha256, unpacks it, merges it and reloads.
- A failed step leaves the running version untouched.
- Running a newer installer merges its snapshot the same way on the next launch.

## Desktop bridge

The Studio hides its menu bar and takes native menu commands only when `window.scoreStudioDesktop` exists.
Every call returns a promise; the two `on…` calls take a callback and return the unsubscribe function.

| Call | Result |
|---|---|
| `getInfo()` | version, commit, selected and installed channel, channels, mode, modes, repo and workspace folders, shell version, `lastUpdate` |
| `checkForUpdate(channel)` | `{ status, current, latest, message }` |
| `applyUpdate(channel)` | `{ ok, kept, message }`, then the window reloads |
| `installUpdate(channel)` | `{ ok, kept, version, message, shellRequired? }` with `onUpdateProgress` events, no reload |
| `restartStudio()` | `{ ok }`, then the window reloads |
| `downloadInstaller(channel)` | `{ ok, message }` with `onUpdateProgress` events |
| `runInstaller()` | `{ ok, message }`, then the app quits |
| `onMenuCommand(callback)` | calls back with a native menu item's id |
| `onUpdateProgress(callback)` | calls back with `{ kind, stage, receivedBytes?, totalBytes? }` |
| `setChannel(channel)` | `{ ok, channel }` |
| `chooseRepoFolder()` | `{ ok, repoFolder, message }` |
| `setMode(mode)` | `{ ok, mode, message }`, then the window reloads |
| `copyEditsToRepo()` | `{ ok, copied, conflicts, message }` |
| `openFolder(which)` | `{ ok }`, where `which` is `workspace` or `repo` |

`lastUpdate` is `{ kept, version, channel }` once after an update and `null` after that.

## Not yet covered

- The `.exe` is unsigned, so SmartScreen asks for *More info* → *Run anyway*.
- The app uses stock Electron and NSIS icons.
- Only x64 is built.
