# Score Studio for Windows

`ScoreStudio-Setup.exe` installs Score Studio for the current user in `%LOCALAPPDATA%\Programs\Score Studio`, with no administrator prompt.
It needs no Node, git or repository checkout.
The **Update** button installs the newest **dev**, **test** or **release** build and keeps your edits.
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

The **Desktop** panel (Tools → Desktop…) holds the repo hooks.

- **Link** picks a checkout that holds every path in `repoMarkers`.
- **Mode** switches between Workspace and Repo, and each root keeps its own drafts.
- **Copy edits to repo** copies every changed or new workspace file into the linked checkout.
- A file that also changed in the checkout is a conflict, which is listed and never overwritten.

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

- **Check** reads `studio-manifest.json` from the channel's release; [studio-manifest.example.json](studio-manifest.example.json) shows its shape.
- The result is `current`, `available`, `shell-required` (a newer app shell, so the button opens the installer download) or `error`.
- **Update** downloads the archive, checks its size and sha256, unpacks it, merges it and reloads.
- A failed step leaves the running version untouched.
- Running a newer installer merges its snapshot the same way on the next launch.

## Desktop bridge

The Studio shows the **Desktop** panel only when `window.scoreStudioDesktop` exists.
Every call returns a promise.

| Call | Result |
|---|---|
| `getInfo()` | version, commit, selected and installed channel, channels, mode, repo and workspace folders, shell version, `lastUpdate` |
| `checkForUpdate(channel)` | `{ status, current, latest, message }` |
| `applyUpdate(channel)` | `{ ok, kept, message }`, then the window reloads |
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
