# DEVELOPER.md — extending AshenSpire

For a practical Visual Studio editing map, common recipes, named icons and
compiler tasks, see [Manual editing](docs/MANUAL-EDITING.md).

How to run, test, and add content. The architecture contract lives in
[SPEC.md §3](SPEC.md); exact engine signatures in
[docs/ENGINE-API.md](docs/ENGINE-API.md). This file is the practical guide.

For how work is branched, reviewed, and merged, see
[CONTRIBUTING.md](CONTRIBUTING.md).

For separate game/art checkouts, composite editor previews, exports and the
release/pin workflow in full Visual Studio, see [Art authoring](docs/ART-AUTHORING.md).

## Open and navigate in Visual Studio

Open the repository root with **File → Open → Folder**. Install Visual Studio's
**Node.js development** workload and Node.js 22.14 or newer; this project has no
root npm dependencies and does not need a generated solution or project file.
The shared [`tasks.vs.json`](tasks.vs.json) adds Play, Serve, Fast core tests,
Full Node test suite, Compile authored content and Build standalone to the
right-click menu for `package.json` in Solution Explorer. Tasks apply only to
the root package file and run from the workspace root. Play and Serve are
long-running server tasks.
See Microsoft's guides for [Open Folder](https://learn.microsoft.com/en-us/visualstudio/ide/develop-code-in-visual-studio-without-projects-or-solutions)
and [custom tasks](https://learn.microsoft.com/en-us/visualstudio/ide/customize-build-and-debug-tasks-in-visual-studio?view=vs-2022)
if Visual Studio's folder view or task menu is unfamiliar.

Use these folders as the first stops when finding code:

| Folder | What belongs here |
|---|---|
| `src/main.js` | Application wiring and the composition root. |
| `src/model/` | Pure game state, formulas, validation and projections. |
| `src/engine/` | Headless game rules, simulation, orchestration and persistence. |
| `src/ui/` | Browser presentation: screens, view models, component models and renderers. |
| `games/ashenspire/content/` | Authoritative authored card, class, enemy, relic, status and related tables. |
| `content/config/`, `content/framework/` | Authored UI configuration and framework definitions. |
| `src/content/generated/` | Compiler output. Change its source data and rebuild; do not author here. |
| `styles/` | Game stylesheets and generated design-token CSS. |
| `tests/` | Game behavior tests, fixtures and the shared Node test runner. |
| `tools/` | Build, validation, QA and repository commands; [`tools/README.md`](tools/README.md) indexes them. |
| `docs/` | Guides, architecture contracts, design notes and review evidence. |

For the dependency boundaries and root-folder rules, see the
[architecture map](docs/ARCHITECTURE-MAP.md). For gameplay authoring, use the
quick reference in [CONTRIBUTING.md](CONTRIBUTING.md) and its linked sections
in this guide. The detailed layout is a contract: keep browser import paths and
generated outputs where the architecture map places them.

## Authoring tools

Authoring tools (Pose Studio, Workbench, editor, UI Studio) live on the `tools-archive` branch.

## Run & test

`package.json` (no dependencies, `"type": "module"`; `tools/hud-component-studio/` has its own `{"type":"commonjs"}` package.json for its UMD files) gives the common commands
short names: `npm start` (launch), `npm run build:standalone` (`launch.mjs --build-only`; not named `build`, so a hosting platform that auto-runs a `build` script does nothing here),
`npm run serve`, `npm test` (the fast core lane) and `npm run test:all` (the full `tests/run-node.mjs` merge gate), the checks
`npm run validate:ui|validate:maps|validate:config|build:game|plantsites|receipts`,
`npm run test:pr` (`tests.yml`'s two test lanes: the core lane, which gates a PR into `dev`, then every discovered test but the slow ones, run on `review`, unsharded, each under `tools/verdict.mjs`; it stops at the first red lane and does not run the gate's receipt-order checks, `node tools/about-changelog.mjs --check-order --pending auto`, or the other PR workflows), and `npm run art:fetch`. Each is the `node tools/...` command it names. Every
tool, what it does and who calls it: [tools/README.md](tools/README.md).

**`styles/tokens.generated.css` is generated** from the design tokens in
`content/config/ui/tokens.json` (`type`, `layer`, `motion`, `touch`, beside `vars`).
Edit the JSON, then `npm run tokens:css` (`node tools/tokens-css.mjs --write`; `--check`
exits 1 on drift and runs in `tests/run-node.mjs`). A token whose custom property
`styles/base.css` already declares (`--t-1`, `--t-2`, `--t-4`, `--tap-floor`,
`--iconbtn-size`) is marked `home` and is not declared again: one home per fact.
`launch.mjs` writes the file before it bundles, `serve.mjs --watch` rebuilds it after
`config-build`, and `index.html` links it straight after `base.css`.

**`npm run lint:style` (`node tools/style-lint.mjs --check`) is a ratchet.** It counts,
per file in `styles/*.css`, the `font-size` px literals below `type.minimum.textPx`, the
bare `z-index` of 100 or more that is not `var(--layer-*)`, and the bare hex colours outside
the token homes (`base.css` `:root` blocks, `combat-symbol-colors.css`,
`tokens.generated.css`), and fails when a count rises above
`tools/style-lint-baseline.json`. To lower it, replace raw values with tokens, run
`node tools/style-lint.mjs --write-baseline` in the same change, and commit the new
baseline; a count that fell without a baseline write still passes, but the gain is not
locked in. Never raise the baseline to go green.

**The built standalone HTML is not committed on `dev`** (since 2026-09-26).
Every rebuild used to upload ~284 MB of new Git LFS objects (the 255 MB full file
and the 29 MB mobile one) and the repository's LFS budget ran out. Now the root
`AshenSpire.html`, every HTML under `build/` and `dist/`, and the `packs/`,
`objects/` and `asset-base.json` beside them are ignored: `node tools/launch.mjs
--build-only` writes them locally, CI builds them on every push and pull
request, and `.github/workflows/dev-preview.yml` uploads the light single file
as the `dev-standalone-<commit>` artifact — that is where a `dev` build is
downloaded. A `dev` clone needs no Git LFS. `tools/verify-shipped.mjs` fails if
any of them is tracked again. Historical builds (and `release`/`main`, which
still carry theirs) remain LFS pointers; readers of those verify content hashes.

A pull request does not commit `buildordinal.json`, and does not edit
`CHANGELOG.md` or `src/content/changelog.generated.js`. Its receipt is a fragment of
its own, `changelog.d/<N>.md` (see *Receipts* below). After a push to `dev`, the
`build-stamp.yml` workflow folds every fragment into `CHANGELOG.md` and deletes it,
rebuilds the merged tree, re-points the receipts of the pull requests that landed,
regenerates `src/content/changelog.generated.js`, and commits those files to `dev` as
`build: stamp <release>.<ordinal> [build-stamp]`. On a pull request and on `dev`, `dev-preview.yml` tolerates a
rebuild that changes only those two derived files; test, release and main still
require the rebuild to change nothing. Promotion from `dev` to `review` (and so on to `test`) waits for
the build-stamp run on the `dev` tip to succeed, and for that tip to be the stamp
commit or a later docs-only bot commit, since `test`'s strict check would otherwise
refuse the promotion. After a successful stamp push, build-stamp dispatches
`dev-preview` for the stamped tip, so its `dev-standalone-<sha>` artifact is that
commit's build. If all three dispatch tries fail, the run fails, but the stamp is
already pushed: rerunning build-stamp redispatches the preview, with no manual
`gh workflow run`, as long as the tip is still the stamp or the stamp with only the
architecture-sync and readme-sync documentation commits above it
(`build-stamp.mjs --stamp-is-current`). Any other commit above the stamp is not
current, and that rerun dispatches nothing. The Pages site's dev channel
is not republished by the bot; see the comment in `build-stamp.yml`.

A pull request with a fragment shares no line with the stamp, so it does not
conflict when a neighbour lands. For an older pull request whose receipt is still in
`CHANGELOG.md`, `pr-restamp.yml` runs `tools/pr-restamp.mjs` after each successful
stamp on every open pull request into `dev` that now conflicts. It merges `dev` into the pull
request's branch, takes `dev`'s box and generated module, re-stamps that pull
request's receipt to the box, and pushes one merge commit when the receipt checks
pass, then dispatches the pull request's checks by hand (a `GITHUB_TOKEN` push starts
none). It resolves conflicts only in the three derived files, and it refuses (exit 3)
a merge that adds to or drops from the set of non-derived files the pull request changes
against `dev` (the set is compared, not each file's content). It asks a person,
with one comment on the pull request, for that refusal or a failed check; the owner's
review gate is unchanged (CONTRIBUTING rule 6).

**Which checks gate a pull request** (owner, 2026-10-11, the stage rules). Every
check runs in one of four stages, and this table is the only list of them. Each
row is one check; a job that a trigger does not start shows as *skipped* on that
trigger, not as missing. The rows are read off each workflow's `on:` block and
the job-level `if:` (`ci.yml` gates each job on its `stage` input for dispatch).

- **Worker push**: a push to `worker/**`, before the orchestrator merges that
  worker branch into its parent (`docs/ai/AI-ROUTING.md`).
- **PR → dev / push to dev**: the base smoke, about five minutes or less. A
  pull request into `dev` is gated by these rows only.
- **test**: a push to `test` (and `alternative/**/test`). The higher-level
  functional suites run here, and `release` never re-runs them.
- **release**: a push to `release`. The polish jobs run here.

Any workflow can be started by hand on any branch (Actions → *Run workflow*).

| Check (workflow → job) | Worker push | PR into `dev` / push to `dev` | test | release |
|---|---|---|---|---|
| `worker-check.yml` → sanity: receipts self-test (`tools/receipts.mjs --selftest`) | yes | — | — | — |
| `receipts.yml` → receipts: selftest; a PR runs `--check --pr auto`, a push to `dev` the range to `origin/test` | — | yes | — | — |
| `dev-preview.yml` → preview: build, standalone artifact, fast gates | — | yes | yes (the build runs again) | yes (the build runs again) |
| `build-stamp.yml` → stamp: fold the `changelog.d/` fragments, rebuild the merged tree, re-point the landed receipts, commit `buildordinal.json`, `CHANGELOG.md`, the generated module and the deleted fragments as `[build-stamp]`, then dispatch `dev-preview` for that commit | — | yes (push to `dev` only; not on a pull request) | — | — |
| `pr-restamp.yml` → re-stamp: after a successful `build-stamp` on `dev`, merge `dev` into each conflicting open PR into `dev` with `tools/pr-restamp.mjs`, push that merge, dispatch its checks; or comment once when a person must merge | — | yes (after a stamp on `dev`; also dispatch) | — | — |
| `tests.yml` → core: engine suite, each tool's verdict, CHANGELOG order (no browser) | — | yes | — | — |
| `tests.yml` → discovered tests, eight shards, `--no-slow` (`SLOW_DISCOVERED` in `tests/run-node-lanes.mjs`; this includes `tests/readme-sync.test.mjs`); runs on push to `review` only (owner, 2026-11-27), no column here | — | — | — | — |
| `quick-start.yml` → Quick start input budget; ordered Core2 stages retain four 500 ms waits and half-rate sprites. `tools/click-impact-probe.mjs` reports raw latency and gates median contact/first-number overhead at 400/750 ms after declared waits, the active authored clip and receipt-derived hit-stop. Requires a real hostile contact and at least three numeric readouts; optional reactions use the real Back control. | — | yes | yes | only when release differs from test |
| `ci.yml` → stage decision (`stage`): a push to `test` is the functional stage; a push to `release` is polish, and also functional when its tree differs from `test` | — | — | yes | yes |
| `ci.yml` → tests (ubuntu, windows, macOS): engine suite and tool verdicts | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → discovered tests, 3 OS, all shards; Windows uses `--no-slow` and runs each of the four `SLOW_DISCOVERED` files in its own Windows job | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → tool self-tests (3 OS, two groups) | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → bundler parse gate (`tools/bundle.test.mjs`) | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → the checks that need a real browser (`browser-guard`) | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → a whole run in a real browser: title to a new run, 0 console errors (`browser-full-run`) | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → every flask menu, and the flask-menu known-bads (sharded) | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → about-changelog known-bads (sharded) | — | — | yes | yes, if the tree differs from `test` |
| `ci.yml` → startup gate known-bads (sharded) | — | — | yes | yes, if the tree differs from `test` |
| `dev-preview.yml` → browser-gates: the reachability gates a phone would fail | — | — | yes | only when release differs from test |
| `map-camera.yml` → re-fit (`map-camera-persistence.mjs --check`, real browser) | — | — | yes | only when release differs from test |
| `map-camera.yml` → full map-camera persistence drive (same job, same push) | — | — | yes | only when release differs from test |
| `tutorial-reach.yml` → first-run tutorial reach, three shards (`tutorial-reach.mjs --only …`) | — | — | yes | only when release differs from test |
| `ci.yml` → what this green does NOT cover (`boundary`, always runs) | — | — | yes | yes |
| `ci.yml` → shipped artifact is this source (3 OS shards) and the three runners built the same bytes (`reproducible`, `reproducible-agree`) | — | — | — | yes |
| `ci.yml` → Fullscreen first through both Settings doors (`display-first`) | — | — | — | yes |
| `ci.yml` → the build stamp's ink and the cold boot in a real browser (`browser-guard-stamp`) | — | — | — | yes |
| `ci.yml` → mobile and combat layout, all five layouts, hint strip and Armoury, and their known-bads (`browser-layout-*`, `browser-hintstrip-plants`) | — | — | — | yes |
| `ci.yml` → idle animation and reduced motion in a real browser (`browser-motion`, sharded) | — | — | — | yes |
| `windows-installer.yml` → build, silent install with the high-res art, start, uninstall; uploads `windows-installer-<commit>`; a push replaces the `installer-release` prerelease ([desktop/windows/README.md](desktop/windows/README.md)) (also push to `main`) | — | — | — | yes |
| `pages-builds.yml` → assemble and prove the site (a push to `dev`, `test`, `release` or `main`) | — | yes (push to `dev`) | yes | yes |
| `pages-builds.yml` → deploy to GitHub Pages (push to `dev` or `release`, or the owner's dispatch with `PUBLISH` for any branch the environment admits; `release` needs the owner's one-time `github-pages` deployment-branch addition, see the workflow header) | — | yes (push to `dev`) | — | — |
| `pages-builds.yml` → per-branch build at `branches/<branch>/latest/` (`build.txt` as text, played by a sandboxed wrapper that keeps no progress) for each open same-repo `feature/*`, `fix/*`, `chore/*` PR into `dev` (after its `dev preview` run; a failed or cancelled preview removes the stale build, since only a successful run for the PR's current head is published; removed on close), plus a PR comment with the link | — | yes (PR into `dev`) | — | — |
| `art-migrate.yml` → intake: a pull request that adds art stays red until the art leaves it (staged in `cehinds/AI-Art` on branch `ashenspire`); runs on `pull_request_target`, so the workflow definition that holds the token is the base's, and a fork gets no token | — | yes (PR into `dev`) | — | — |
| `art-migrate.yml` → pin bump: pushes `bot/art-pin-<tag>` and opens its pull request into `dev` with `ART_REPO_WRITE_TOKEN`, so CI runs on it (schedule every 6 h, dispatch, `art-release` event; not a gate) | — | — | — | — |
| `sync-dev-to-alternative-dev.yml` → alternative sync (a PR runs it only when its paths change; hourly schedule) | — | yes (push or PR into `dev`) | — | — |
| `architecture-sync.yml` → refreshes `docs/ARCHITECTURE-CURRENT-DEV.md` (not a gate) | — | yes (push to `dev`) | — | — |
| `readme-sync.yml` → refreshes the README generated regions with `--write` (not a gate) | — | yes (push to `dev`) | — | — |
| `sync-test-to-alternatives.yml` → syncs the alternative pairs and dispatches their checks (not a gate) | — | — | yes | — |
| `worker-branch-cleanup.yml` → deletes origin `worker/**` branches merged into `test` (not a gate) | — | — | yes | — |
| `restore-test-branch.yml` → recreates `test` from `release` when it is deleted (not a gate) | — | — | — | — |


Settings: the header exposes **Reset to defaults** in both the title modal and
in-run Settings. It confirms and uses the existing reset/Undo path, including
promoted defaults and retired tuning keys. A device with non-default preferences
gets **Keep local settings / Use defaults** once per build, after the startup
gate and optional profile sync. Escape keeps local values. The acknowledgement
is `meta.settingsChoiceBuild`; settings navigation and onboarding markers do not
trigger the choice. Keeping local values releases promotion ownership of stored
values while missing values receive defaults. Fresh profiles start on defaults.

Settings: `src/ui/screens/settings.js` draws only the open Advanced topic and
searches every section; `src/ui/buildChannel.js` decides whether the debug-only
sections (tuning, layout, import/export, Defaults & sync) are shown — the
Settings → Advanced → Developer tools toggle, on by default for dev and test,
off for an unrecognised file, and hidden (always off) on main and release;
`src/model/settingsSync.js` keeps a
settings profile on GitHub. Review, design and next steps are in
[docs/SETTINGS-REVAMP.md](docs/SETTINGS-REVAMP.md); run
`node --test tests/settings-revamp.test.mjs`.

Every stat — HP, Mana, Stamina, Actions, opening hand, draw per turn, hand
size, AR, DR, PR, Ward, Poise — is one row of `src/content/derivedStats.js`
(ruleset 7, SPEC §3.5), priced by `statRowValue` in `src/model/derivedStats.js`.
`src/model/statRows.js` decides which rows a run, fight or preview reads (the
run's snapshot, the retired homes restated exactly for a pre-ruleset-7 run, or
the live table) and converts the retired settings keys. Hand behaviour options
live in `games/ashenspire/content/balanceHandRules.json` (defaults), `src/model/handRules.js`
(settings and the fight's rows), and `src/engine/handRules.js`
(draw/retention/discard planning). Run
`node --test tests/stat-rows.test.mjs tests/hand-rules.test.mjs tests/advanced-config.test.mjs tests/advanced-settings-groups.test.mjs`
for the focused rules, persistence and settings checks. Advanced → Stats →
Draw & hand keeps the Opening hand, Draw / turn and Hand size rows beside the
discard controls, under a live worked example.

`node tools/launch.mjs --build-only` writes **one tree** into `build/` and
`dist/` (docs/EXTERNAL-ASSETS-PLAN.md step 8e, owner answers 2, 3 and 6): the
pack-shaped game file `AshenSpire.html` (~10 MB of code, no media) with
`asset-base.json`, `packs/` and `objects/` beside it, and the **light single
file** at `download/AshenSpire.html` (~140 MB at 0.7.1.1790, every byte inline, held to no
byte budget); `dist/` also gets the version-stamped `AshenSpire-<version>.html`,
and the root alias `AshenSpire.html` is the light single file. **By default
the pack-shaped file's tier is light** (owner, 2026-09-26: dev builds are
light only; test joined full art 2026-10-04): the light and common packs, edition `light`. The light art, in
the packs and in the single file, comes from the light pack of the fetched art
release (`.art-cache/<tag>/light/`; run `node tools/fetch-art.mjs --pack
light,common` first — see *The art release* below). `--full-art` builds
the test/release/main shape: the high, light and common packs, default tier and
edition `high`, falling back to light. CI passes `--full-art` for `test`,
`release` and `main` (owner, 2026-10-04: art is linked from test on). The light single file is built either way and always
says `light`. The full-art single file (~255 MB) and the separate mobile file
are retired, and `bundle.mjs --mobile` is refused by name. **The art is not in
this repository** (docs/EXTERNAL-ASSETS-PLAN.md step 13): `assets/`,
`assets-mobile/`, the fonts, the score's MP3s, `map-detail/` and `art/` live in
`cehinds/AI-Art` on branch `ashenspire`, which generates the light twins and packs the release
(see *The art release* below); an art change is a PR there, then a PR here that
bumps the pin and matching canonical manifest atomically. Display images now live in the common pack; the eight display JSON/Markdown catalogs remain game data. `art-manifest.json` lists every asset id (its runtime `assets/…`
path) with the file each tier ships — `light` (`assets-mobile/…` in the light
zip) and `high` (`assets/…` in the high zip), each with bytes, sha256 and pixel
size; the placeholder tier has no file. `node tools/art-manifest.mjs --write`
rebuilds it from the pinned release (each zip held to its pinned sha256, and
the manifest inside it), and `tests/art-manifest.test.mjs` fails the core suite
when it is malformed, edited by hand, or disagrees with a fetched pack's own
manifest. The manifest's ids are exactly the paths `assetUrl()` in
`src/ui/assetmap.js` resolves; `assetUrl()` checks an optional high-res source
first (built from a manifest by the Art quality setting), then the built-in
art. Not yet covered: game code still builds many `assets/…` paths from
templates, and the CSS `url(../assets/…)` backdrops bypass `assetUrl()` in the
source tree and the light single file (the pack-shaped build reads them through `ASSET_CSS`).
Schema 2 (docs/EXTERNAL-ASSETS-PLAN.md, step 2) adds `common` ids with one
`{path, bytes, sha256}` record each: the 15 fonts under `assets/fonts/`,
`licenses/OFL.txt` (read from `asset-data/fonts/OFL.txt`), `music/manifest.json`
and the score's MP3s, and the `map-detail/` tiles; readers that walk the light
and high twins skip them. `node tools/asset-pack.mjs` writes the plan's pack
format from the fetched packs into `build/asset-pack/` (ignored): a content-addressed
`objects/<xx>/<sha256>.<ext>` store and `packs/<pack>-<digest12>.json` indexes
for `light`, `high` and `common`, each with its `.js` twin, plus the
`packs/fonts-<digest12>.js` sidecar; `--check` verifies a written tree and
`tests/asset-pack.test.mjs` covers it. **The web edition reads them** (step 3a):
`bundle.mjs` (the pack shape, its default since step 8e) writes the packs beside its HTML (`light` and
`common` with `--light`; `high`, `light` and `common` without it), stamps each
index's sha256 and the default tier into `ASSET_PACKS` (`src/ui/assetPacks.js`),
and the loader checks the indexes at boot and resolves ids to objects through
`setBuiltInSource()` in `src/ui/assetmap.js` (high → light → placeholders when
an index is missing or fails its pin; `tests/asset-packs.test.mjs`).
The CSS assets follow the same index (step 3b): `tools/asset-css.mjs` moves the
"AS Lore" `@font-face` rules into an `ASSET_CSS` template with `{{id}}` slots,
turns each backdrop `url()` into `var(--as-css-<id>, none)` defined there, and
inlines the two SVG masks as `data:`; the loader fills the slots from the index it
used (light when high failed) and injects one `<style data-asset-css>`, and a
failed load injects nothing (no backdrop, system faces; `tests/asset-css.test.mjs`).
The map-detail tiles and the shipped score follow the common index too (step
3c): `mapDetail.js` loads each tile as an image of
`assetUrl('map-detail/<hash>/<edge>/<x>-<y>.webp')` and `audio.js` reads
`music/manifest.json` and its tracks through `assetUrl()`, so the web edition
carries no `map-detail/` or `music/` folder; the light single file served over http(s)
and the source tree still read those folders beside the page (`tools/serve.mjs`
answers them from the fetched common pack; `tests/music-tiles-index.test.mjs`).
`node tools/verify-external.mjs` checks the tree on disk (D: every `ASSET_CSS`
slot names an id the common index or every art tier lists; E: the common index
lists every tile and track, and no `map-detail/` or `music/` copy is beside the
HTML) and
`node tools/external-play.mjs` loads it in Chromium (`--expect-tier light` for a
high-default build whose high index was removed; `--block-index` holds and then
refuses every index: the startup gate must be drawn at once with its "Loading
art…" line, the title must wait for the load and then offer Retry, and Retry
must load the art). The cold boot of the web edition draws the startup gate
while it loads (step 5): its status line and the critical set it counts
(`content/config`, `presentation.startupGate`) are `src/ui/bootArt.js`, the
words are `art.*` rows of `uiStrings.csv`, and a failed load shows a notice
with Retry on the title and in Settings → Art quality
(`retryBuiltInArt`, `tests/boot-art.test.mjs`). The light single file is
unchanged: its `ASSET_PACKS` stays null and the loader does nothing.

**On Pages** (step 6b): `tools/pages-site.mjs` serves each build whose rebuild
writes that web edition as the page at `/<branch>/<ordinal>/`, with an
`asset-base.json` beside it and its packs and objects in one store at the
site root shared by every build (`tools/pages-store.mjs`), and its light
single file whole at `/<branch>/<ordinal>/download/AshenSpire.html`, which
the Download links and the in-game downloader (`build.json`'s `download`)
name. `/sw.js` is the service worker (`tools/pages-sw.mjs`: objects
cache-first and hash-checked, Range answered `206`, pages network-first; its
kill-switch is the committed `SW_KILL`), registered only by Download & saves
→ *Make available offline* (`src/ui/offlineInstall.js`). `pages-site --check`
proves the store, the bases, the downloads and `sw.js`; its `--selftest`
plants each known-bad. `node tools/pages-offline.mjs` drives the worker in
Chromium over `serveDir` (`tests/pages-sw.test.mjs` runs it in a sandbox).
**To pull the worker** from every browser that kept a build: set
`SW_KILL = true` in `tools/pages-sw.mjs` and merge that PR to `dev`, whose push
republishes `/sw.js` as the kill-switch; each browser deletes its `ashen-`
caches, unregisters and reloads the windows it controlled on its next visit.
Leave it published for weeks, then set it back in a later PR. Publish it from
`dev`: a site published by a pre-6b `pages-site` has no `/sw.js`, and a 404 does
not unregister a worker (docs/EXTERNAL-ASSETS-PLAN.md, *Step 6b as built*).

**The art release** (docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md step
11). `art-release.json` (schema 2) pins one release of `cehinds/AI-Art` on branch `ashenspire`:
its tag (currently `ashenspire-hd-assets-v24`) and three zips with their sha256s — `high`
(`hd-assets-v24.zip`, the full art), `light` (`light-assets-v24.zip`, the
`assets-mobile/` twins) and `common` (`common-assets-v24.zip`: the fonts,
`licenses/OFL.txt`, the music, the map tiles and `assets-display/` images). `node tools/fetch-art.mjs`
fetches all three (`--pack high|light|common`, a comma list, or `all`), refuses
a zip unless its sha256 is the pinned one and every file matches its record in
`art-manifest.json`, and unpacks each into `.art-cache/<tag>/<pack>/`
(gitignored). The art repository is public, so no token is needed: the
download uses the release's public URL. `ART_REPO_TOKEN` (else `GITHUB_TOKEN`),
when set, only raises GitHub's rate limit. A failure names its cause (token refused, repository unreadable,
rate limit, network). `--from <zip>` verifies a zip already on disk (its pack is
read from its name); `--recheck` re-hashes a cache. The trees left this
repository at step 13 (history is untouched: older commits still carry them),
so `--agree`, step 11's proof that the caches and the trees were the same
bytes, is retired and exits 2. **To adopt a new release:** edit the tag and the
three zips' names and sha256s in `art-release.json`, run
`node tools/art-manifest.mjs --write` (it reads each pinned zip, from
`--from <dir>` or downloaded, and writes the union of their own manifests),
then `node tools/fetch-art.mjs --pack all`.

**Every reader of the art reads the cache** (steps 12 and 13). **A fresh clone
fetches before it builds or plays:**

```
node tools/fetch-art.mjs --pack light,common   # what a light build and the tests' art ids need
node tools/fetch-art.mjs --pack all            # also the high pack: --full-art builds, served
                                               # /assets/ at full resolution, the art checks CI runs
```

The builds (`bundle.mjs`, which `launch.mjs` runs, and `asset-pack.mjs`, whose
`--source` defaults to `auto`), `tools/serve.mjs` (a request under `/assets/`,
`/assets-mobile/`, `/assets/fonts/`, `/music/` or `/map-detail/` of a served
checkout) and the browser tools' sandboxes take
those paths' files from the fetched packs through `tools/art-source.mjs`
(`/assets/` is the high pack; without it `serve.mjs` answers with the light
pack's twin, so source play still has art after a `light,common` fetch), and
the checks ask `art-manifest.json`, not a tree, whether an art id ships and what
its bytes hash to. A pack that is not fetched is an error that names the fetch;
there is no tree to fall back to. `ASHEN_ART_SOURCE=trees` reads the trees'
paths under a sandbox root that copied them there on purpose
(`copyPackTrees`); CI's `ASHEN_ART_SOURCE=cache` is the default behaviour.
`node tools/art-source.mjs --which` prints where each tree is read from. CI
fetches all three packs in every job. The authoring tools that read `art/` or
write the shipped trees (the `*-ship`, `*-build` and `*-check` art tools, the
three `*-animation-browser` QA tools, `parchment`, `reaver-attack-animation`)
stop by name here (`tools/art-authoring.mjs`) until they move to the art
repository (docs/ART-REPO-PLAN.md step 5); `tools/score/render.mjs` needs
`--out <dir>` (the shipped renders are made there). The pin and the manifest are
build identity (`BUILD_IDENTITY_FILES`). `tools/zip.mjs` is the same file the
art repository packs with; `tests/fetch-art.test.mjs` pins their shared vector.

**Settings → Display → Art quality** (`src/ui/artTier.js`, `src/ui/highResArt.js`):
*Auto*, *Light* and *High* choose which pack the web edition loads (step 8c of
docs/EXTERNAL-ASSETS-PLAN.md). *Auto* is light on a narrow layout
(`data-layout="narrow"`), on a screen whose short side is at most 600 CSS px
(a phone in either orientation), with Save-Data on or with
`navigator.deviceMemory` at or under 2 GB, and the build's default tier otherwise; *Light* and *High* force
one. The boot load asks for that tier, a change in play reloads the indexes and
re-points the images on screen (a switch that cannot load keeps the art already
shown), and the loader's fallback still applies (High on a build without the
high pack, or whose high index fails, shows light). The light single file and
the source tree pin no packs, so there *Light* and *High* are disabled and the
row says why. A stored *Built-in* (the old default) reads as *Auto*.
*Local high-res* lays full-resolution files over Auto's tier
from a folder served beside the game (`hd/art-manifest.json` plus `hd/assets/…`,
found over http) or a folder the player picks (any build, `file://` included;
the browser hands the files over for this page only, so a reload asks again).
Anything the folder lacks stays built-in; images already on screen are swapped
in place and pose preloads are dropped. The setting is `LOCAL_ONLY_KEYS` in
`src/model/settingsSync.js`: never saved to or loaded from a sync profile. Serve the whole web directory for
mobile testing. Rendering-quality behavior and performance checks are described
in [Mobile performance](docs/MOBILE-PERFORMANCE.md).

Tag assignments and source ownership are documented in [docs/COMBAT-TAG-SOURCES.md](docs/COMBAT-TAG-SOURCES.md).
Run `node tools/attack-source-audit.mjs --write` after editing the tag junction;
`--check` verifies complete attack-source mappings and the review table.
`node tests/run-node.mjs` includes its focused engine regression suite.

Layout numbers (sizes, positions, layers, timings, which parts appear) are
authored as JSON in `content/config/`, the third authored tree after
`games/ashenspire/content/` and `content/framework/`. Its README explains the folders,
the sections, and the `"$name"` variables. `node tools/config-build.mjs`
compiles it into `src/config/generated/ui.js` (`uiConfig`), and
`tools/launch.mjs` runs it before every build. `--check` is the drift gate that
`tests/run-node.mjs` runs, and `tools/content-build.mjs` refuses a config file
the generated module wasn't compiled from. `src/content/wireframeUi.js` is now
a compatibility shim composed from `uiConfig`, so change the JSON, never the
shim or the generated module.

Boss destinations are assigned when an act map is created. `bossIds` lists the
terminal nodes, each carrying its saved `encounterId`; `bossId` remains a
compatibility alias. Resolve the chosen terminal through
`bossEncounterForNode()` in solo play and simulations. Legacy maps without this
metadata resolve their original act boss without consuming RNG. Run
`node tests/branchingBosses.test.mjs` for topology, deterministic selection
and real save-manager round trips.
Loading validates explicit and legacy boss references before accepting a save.
Existing destination labels refresh from current content without changing the
saved graph's paths, encounter identities, selection or RNG counters. Run
`node --test tests/legacyBossReferences.test.mjs tests/bossDestinationLabels.test.mjs`
for content-update regressions in save restoration.
Enemy expansion checks: `node tests/expandedRoster.test.mjs` covers all 46 new
moves, phases, seeded encounter reachability and ten named boss locations.
`node tests/branchingBosses.test.mjs` covers map and save compatibility.
`node tools/attic/card-feedback.mjs --standalone` checks arrival/play/outcome feedback
using trusted desktop and phone inputs, including OS and in-game Reduced motion.
`node tools/motion-probe.mjs` boots `?shot=combat&shotSeed=MOTION1` in Chromium
and checks that every combatant has visible, loaded artwork that holds still at
rest, at boot, after a turn, and with the player redrawn in Rendered and Classic
styles. Twenty RAF samples check actual art bounds, active displacement on its
ancestors, and nonblank stable canvas pixels; Default retains its authored
fixed-rest anchor, scale and pose check. Resting fighters have no continuous bob;
bounded attack/reaction clips and visible status/aura feedback remain enabled. It then plays one full turn under the Reduced motion setting with
the OS preference emulated, the setting alone and the OS alone: no animation
`document.getAnimations()` or `Element.animate()` reports may run longer than
0.01 s (a CSS animation or transition that ends between two frames is caught
by its end event), and no script flipbook or tween (3+ changes to one element
inside 1 s) may run. A motion-on turn is the control that proves the sampler sees both
kinds. A hand with no Attack is passed with End Turn until one is drawn (the
selftest runs one plant and its clean copy at `--seed T14`, an all-Skill opening hand). `--selftest` plants sixteen known-bads through `doorplant.mjs` (CI runs them in 3 shards, `--shard i/3`).
`node tools/attic/perf-probe.mjs [--runs N] [--scenario combat,map,hand,transitions]` measures mobile performance (390x844, 4x CPU throttle, real touch input): frame times, long tasks, layout/paint totals, a CPU profile and the DOM census per scenario, median of N runs; it measures only and writes raw JSON outside the tree (baseline: docs/PERF-MOBILE-BASELINE.md).
Enemy inspectors use `enemyMoveCards()` as a read-only presentation of the
existing weighted move selector; rendering never chooses or rerolls an intent.
Attack motion uses the actor/action, tag, intent and neutral precedence in
`src/content/actionAnimations.js`. Keep those mappings separate from mechanics.

`node tools/full-run-probe.mjs` (FINISH §3 "A browser full run") plays one
whole run in Chromium from a normal boot of the source tree, served as
`tools/launch.mjs` serves it: the startup gate and the title's
New Game, character creation step by step with the fixed seed (`--seed`,
default `FULLRUN1`) typed into the Review's Seed field, the act map, a first
fight played with the Attack cards in hand, the map walked to the act boss
(later fights resolved through `window.__combat`), the boss left to kill the
character with End Turn alone, Return to title, and a second New Game to a new
act map. Red on any `console.error`, uncaught exception or browser-logged
error over the drive; the optional `assets/sfx/<id>.ogg` sample 404s
(`src/ui/audio.js`) are set aside by name and counted (about 18–19 a run;
the count varies with timing). `--check` prints the verdict lines only; CI runs
it in `ci.yml`'s *a whole run in a real browser* job (`browser-full-run`, test stage).
About 4 minutes locally. `--selftest` (seconds, no browser; run by
`tests/full-run-probe.test.mjs`) plants a `console.error`, an uncaught
exception and non-sound 404s through the drive's own classifier and requires
each red, and an optional SFX 404 set aside.

Painted enemy art is selected in `src/content/enemyArt.js` and rendered through
the shared `enemySprite()` asset function. The twelve PNGs in
`assets/enemies-unity/` are unchanged imports from the Unity fork; retain their
384px square canvas and common foot anchor when replacing them. Keep the
original sprite files as fallback assets. See CREDITS.md and the extraction
manifest (`asset-data/enemies-unity/provenance.json`) for provenance.
Combat stature is presentation-only: `CombatSpriteScaleModel.js` uses the
encounter pool to keep elites at 1.75x and bosses at 2x (Ashheart Dragon at 3x).
`combatSpriteGeometry.js` caches visible idle bounds, while painted player
stages expose their existing authored idle bounds. The shared formation fit
reduces all art together when space is limited, retaining per-row depth and
ground anchors. Names, health bars and their inspection targets do not shrink.
Run `node --test tests/combat-sprite-scale.test.mjs` and
`node tools/attic/combat-sprite-scale-qa.mjs` against `COMBAT_QA_URL`; set
`COMBAT_QA_OUT` for screenshots outside the checkout. The browser check needs
Playwright and Edge and covers elite/boss ratios, feet, health bars, card
selection and returning from an enemy turn at desktop and narrow widths.
The fourteen new frames in `assets/enemies-expansion/` use the same canvas,
left-facing orientation and foot anchor (192, 364). They are transparent idle
paintings; runtime motion supplies their action feedback, not authored attack
strips. Preserve both imported Unity art and the original fallback assets.

Armament trading uses `src/model/armamentTrading.js` for inert quotes and atomic
commits. Stored ownership, equipped sets, capacity, currency and stock revisions
are rechecked at commit. Selling retains upgrades, mount history and permanent
discovery; it removes only card instances granted by the sold item. Legacy shops
without the new shelves retain empty shelves instead of rerolling their stock.
Run `node --test tests/armamentTrading.test.mjs` for purchase, sale, stale quote,
mounting and save round-trip coverage.
Shop kinds (SPEC §14.2) are data in `src/content/shops.js`: each kind is a list
of offerings (`enabled`, `chance`, `weight`, and any price or stock number, each
with a `[NOTE]`) plus a `guaranteedMinimum`. `src/model/shopKinds.js` validates
the table and generates the Advanced → Shops rows (`gameConfig.shops.*`, frozen
per run); `src/engine/shopKinds.js` rolls the kind and the offerings on the
`shopOffers` stream, while the market's shelves still roll on `shop` through
`buildShopStock`. A kind gets a weight row, and may carry a non-zero weight,
only once its screen is in `SHOP_KIND_SCREENS`. Run
`node --test tests/shop-kinds.test.mjs`.
The market additions (SPEC §14.3) are market offerings too: `armour`,
`smithStones`, `sigils` and `innRest`, each at a chance below 100. Their stock
rolls on `shopOffers` after the offering roll (`buildMarketStock`), their
purchases are plan/commit pairs in `src/model/marketAdditions.js` (the inn
rest's commit, which runs the inn's location visit, is `commitInnRest` in
`src/engine/shopKinds.js`), sigils are `src/content/sigils.js` (owned in
`run.sigils`, slots in `run.sigilSlots`, `src/model/sigils.js`), and a bought
armour set is recorded in `run.loadout.boughtArmour`, which `ownership()`
reads. Run `node --test tests/market-additions.test.mjs`.
Step 5b adds `skillBooks`, `reviveTokens`, `questEvent` and `companions`.
Skill books and revive tokens are `src/content/consumables.js`, carried as
counts in `run.consumables`; companions are `src/content/companions.js`,
travelling in `run.companions`. Every number either file authors is a
`gameConfig.consumables.*` / `gameConfig.companions.*` Settings row. A
companion's effect is its `family = companion` row in `tagging.csv` (a leaf
under the `companion` branch of `property`), mounted at combat start as a
`companion` carrier. Reading a book (the Armoury's Inventory), selling one
back, settling a fight and the content checks are `src/model/consumables.js`;
a revive token is spent at the death point in `src/engine/actions.js` from
the fight's copy of the counts, which rides the combat snapshot. Run
`node --test tests/market-additions-5b.test.mjs`. How many cards a shelf of resting cards
holds — the merchant's shelves, a mount's deck list — is authored once at
`content/config/ui/components/card.json -> sizing.shelf`, laid out by
`.card-shelf` in styles/kit.css, and checked by
`node --test tests/card-shelf.test.mjs`. Weapon-art packages are authored in
`games/ashenspire/content/weaponCardPackages.json`; regenerate with `node tools/content-build.mjs`.
Combat HUD regression checks: `node tools/attic/combat-hud-menus.mjs` exercises
desktop and phone potion quantities, cancellation, weapon-art targeting and
separate pile tabs. `node tools/attic/ui-sweep.mjs --out docs/sweep` photographs every
room at a desk and a phone width and asserts the facts the 2026-09-11 review's
fixes stand on (the run band on every room, wrapped event choices, the phone
action row, the map camera under reduced motion). `node tools/screenreach.mjs --only 390x650` checks reachable
controls across screens. Potion selection uses the shared flask action plan;
only explicit Use may spend a charge. The map Quick Access faces retain real
44px target boxes to prevent neighboring invisible hit regions overlapping.

```
# play (no build step): the source tree, served with its media
node tools/serve.mjs   # then http://localhost:8080 (or node tools/launch.mjs, which builds first)

# build the authored trees (launch.mjs runs the first two for you)
node tools/config-build.mjs            # content/config/**.json → src/config/generated/ui.js
node tools/content-build.mjs           # games/ashenspire/content/* → src/content/generated/ (+ the tag tree's views: tags, domains,
                                       #   pairings, property rules, and src/framework/data/{properties,relations}.js)
node tools/framework-data-build.mjs    # content/framework/*.json → src/framework/data/ (entities, terms, assets, …)
node tools/config-build.mjs --check    # drift gate: the generated UI config is current

# tests — the index is derived, never hand-counted (SPEC §8): grep -n "test('" tests/engine.test.js
node tests/run-node.mjs        # CI-style, exits 1 on failure (runs config-build --check)
node tests/run-node.mjs --no-selftests    # the fast half: engine suite, every *.test.mjs, tool verdicts
node tests/run-node.mjs --selftests-only  # the slow half: each tool's --selftest known-bad corpus
# or open tests/index.html in a browser — same suite, green/red list
```

**What is JSON-authored now.** Relics, stances, flasks and the authored statuses
are authored in `games/ashenspire/content/relics.json`, `stances.json`, `flasks.json` and
`statuses.json`; `node tools/content-build.mjs` compiles each to
`src/content/generated/<kind>.js` (`launch.mjs` runs it before every build,
`--check` is the drift gate), and `src/content/relics.js`, `stances.js`,
`flasks.js` and `statuses.js` import the generated module so every importer is
unchanged (`statuses.js` also joins the derived `expansionStatuses` from
`combatStatusRules.js`, which stay JS). Base cards come through
`tools/base-cards.mjs`; the interface strings (`uiStrings.csv`) and the node
tables are CSV/JSON in `games/ashenspire/content/` too. Events and the class card files are
still hand-written JS and follow the same way in later changes.

Every `*.test.mjs` in the repository runs: `tests/run-node.mjs` finds them
(skipping the folders `runner.discovery` names) and hands them to one `node --test`. A new test file needs no
registration. The runner settings live in the `runner` block of
`tests/registry.json`: discovery, the shard time limit, Windows concurrency and
the closed lanes. A file that must not be spawned there goes in
`runner.lanes.elsewhere` with the reason. A file that spawns full simulation runs
goes in `runner.lanes.slow` (read as `SLOW_DISCOVERED` in
`tests/run-node-lanes.mjs`), also with its reason: the
discovered shards on a push to `review` pass `--no-slow`, and
`ci.yml` runs the complete corpus on every push to `test`: Linux/macOS keep
all files in `test-discovered`; Windows uses `--no-slow` there and runs each
`SLOW_DISCOVERED` file once in the `test-discovered-slow-windows` matrix. The
isolated native `node --test` jobs retain every seed and assertion under the
same 20-minute job limit, without sharing a runner with other test files.
The historical combat-v1 `docs/BALANCE.md` drift test runs only when the
default author in `games/ashenspire/game.json` uses the Current preset's core.
The configured Core build reports an explicit skip before spawning its
300-seed report. Manual `node tools/balance.mjs` remains available; shared
runsim checks, report/parser contracts and simulation unit tests stay active.
`.github/workflows/tests.yml` runs the core suite as a Linux job on a pull
request into `dev` and on a push to `dev`, and the core suite plus the eight
discovered shards on a push to `review`; the slow files, the tools' self-tests and the bundler's parse-gate
fixtures (`node tools/bundle.test.mjs`, several minutes) run in `ci.yml` on a
push to `test` (see *Which checks gate a pull request* above).

Every browser tool launches Chromium through `tools/browser.mjs` (`CHROME`
picks the binary). The wait for Chrome's DevTools endpoint is never shorter
than a launch floor, `LAUNCH_FLOOR_MS` (30000 ms), whatever `timeoutMs` the
tool passes, because a cold Chrome start on a GitHub runner can take longer
than the 12000 ms most tools ask for (D35). Set `ASHEN_BROWSER_LAUNCH_MS` to
change the floor in ms (`0` turns it off; a value that is not a whole number,
or is above 2147483647, is ignored). A browser that exits or fails to start
still fails at once; only a slow one is waited for.
`node --test tests/browser-launch-floor.test.mjs` covers the floor.

Escape and pad B are one input: `src/ui/input.js` dispatches a pad press as
its bound key at the document, and a screen whose Back is a plain button marks
it `data-back`, which input.js presses on an Escape nothing else took (D41 in
docs/FINISH.md). `node --test tests/escape-back.test.mjs` covers the rule in the
suite; `node tools/escape-back.mjs --check` (hand-run, real Chromium) drives
every screen in its table with one Escape and one pad B.

```
# what raises the red failure banner, and what must not
node --test tests/debug-banner.test.mjs
```

The failure banner (`src/ui/debuglog.js`) is the game's one claim that a control
died, so it must never make that claim about a working screen. `window.onerror`
also carries browser *notifications* — `ResizeObserver loop completed with
undelivered notifications` is the one a player met, arriving with no filename and
no line (`at :0`) because there is no throw site. Those are logged as `NOTICE`
and raise nothing; `isBenignPageNotice()` is the anchored classifier, and
`tests/debug-banner.test.mjs` holds both edges.

## OpenRouter for dev tools (`tools/lib/openrouter.mjs`)

A zero-dependency, server-side OpenRouter client for Node tools. It must never be imported from `src/` or browser code (the game references
no AI service; `node tools/ai-disclosure.mjs --check` enforces it).

- Key: `OPENROUTER_API_KEY` in your shell, or in `.env` at the repo root. `.env` is
  gitignored (`*.env`); never commit the key. `.env.local` is not ignored, so do not use it.
- Check it: `node tools/openrouter.mjs --check` (prints usage and limit, never the key or its label).
  Ask a model: `node tools/openrouter.mjs --model <slug> --system "..." "prompt"`.
- Default model is `$OPENROUTER_MODEL` or `openrouter/auto`.

```js
import { openRouterKey, chat } from './lib/openrouter.mjs';
const key = openRouterKey(); // throws a clear message when unset
const { text } = await chat({ key, messages: [{ role: 'user', content: 'Name a boss.' }] });
console.log(text);
```

Browser UIs must call a local server route that uses this module,
never OpenRouter directly, so the key stays on the machine running the server.

## Deterministic gate: tools/jev.mjs

`node tools/jev.mjs <triage|checks|regen|restamp|devmerge>` is a zero-dependency gate that applies fixed rules before any model sees a failure. `triage [log]` matches a CI or local log against `tools/jev.rules.json` (stale generated files, conflict markers in generated files, receipt order, golden hashes, sparse-checkout ENOENT, runner loss, uistrings and mechanics-generate drift); `checks` runs the fast-check list and triages each failure; `regen` rebuilds every generated file, including the token and HUD-layout CSS projections (config-build and framework-data-build before content-build, which refuses config whose source hashes do not match `src/config/generated/ui.js` and framework JSON with no generated mirror); `restamp` (orchestrator only) re-points a PR's receipt at `buildordinal.json`; `devmerge` merges `origin/dev` into the current branch, resolving the derived files, and never pushes. Each command prints one JSON line (`--human` for text); exit 0 is resolved, 1 is explained with no safe fix, 2 needs a model. To add a rule, append it to the JSON and add a fixture to `tests/jev.test.mjs`. Skill: `.claude/skills/jev/SKILL.md`.

## Where a build comes from (not committed since 2026-09-26)

`node tools/launch.mjs --build-only` still writes the build tree into `build/`
and `dist/` (the pack-shaped `AshenSpire.html` with its packs, and the light
single file at `download/`) and the root alias, but only to your working tree:
git ignores them. Do not commit the box it moves (`buildordinal.json`): the
build-stamp workflow commits it on `dev` after a merge. Never commit the HTML.
To play a build you did not make, download the `<branch>-standalone-<commit>`
artifact from that commit's workflow run: every pull request into `dev` and
every push to `dev`, `test`, `release` and `main` uploads one. A tool or test
that reads a build builds it first, or is handed that artifact; it never
skips because a build is missing. The full contract, including the ordinal
and Pages, is in
[docs/versioning.md](docs/versioning.md#builds-are-not-committed-2026-09-26).

## The CI door: a tool's silence is not its success (#12)

Every CI step that runs a checker is wrapped:

```
node tools/verdict.mjs -- node tools/verify-shipped.mjs
```

`verdict.mjs` refuses two greens CI used to accept, because CI reads exit codes
only: a tool that **exits 0 printing nothing** (its `main()` never ran on that
platform) and a tool whose verdict **counts zero** ("OK — 0 checks passed").
Exit codes are distinct on purpose — `3` is silence, `1` is a real failure or a
zero-work green, `4` is a child killed by a signal, and **`2` is *the harness
could not run*** — because those need different fixes.

**A harness death is not a finding.** An unhandled throw or rejection in a Node
child exits `1`, which is the same code as *a check ran and failed* — so the door
merged the two states it exists to keep apart, for the commonest instrument death
in this tree. It now answers **`2` (HARNESS could not run)** when a child exits
exactly `1` and its output carries Node's fatal-exception signature: a stack
frame together with the `Node.js vX.Y.Z` trailer Node prints only on the uncaught
path. Nothing else moves — `2`, `4` and any other code were already distinct.
**The boundary is the tell, not the word "Error":** a tool that catches its own
error and deliberately exits `1` is a finding and stays `1`, even if it prints a
stack; a non-Node harness that dies unhandled has no trailer and is read as a
finding. Both edges are planted in `--selftest`.

**So a tool that CI trusts must print a counted verdict.** The accepted forms
are a closed table at the top of `verdict.mjs` (`N checks passed`, `PASS — n/m`,
`GREEN (n/m)`, `n passed, m failed`, `N caught`, `n of m … ran`, `OK — N/N …`).

**The verdict line ENDS at its counted claim** (a closing `.` aside). Anything
trailing — prose, a semicolon, an extra clause — is unrecognised grammar and is
refused by name; print commentary on its own line. That is a contract rather
than prose to interpret, and it is deliberate: satisfying "accept *no failures*,
reject *errors occurred*, reject *one check failed*" is natural-language
understanding, which is unbounded, and every loss there is either a lie accepted
or an honest tool called a liar. **The cost is bounded and was paid in the same
commit: six summary lines in this repo carried trailing prose and each was a
one-line correction.**

**The line must state an unqualified success**, and the door proves it: a ratio
must be whole (`PASS — 1/27` is refused), a suite must report zero failures
(`1 passed, 4 failed` is refused), a negated line is never a verdict (`NOT PASS
— 1/10`), and **two verdict lines are ambiguous** — a tool that says `9 checks
passed` and later `0 checks passed` must not be readable as either. An unknown
grammar is silence, loudly, with the tool named.

**Wrapper flags are read only before the `--`.** `verdict -- node tool.mjs
--selftest` runs the *tool's* self-test; the separator is required.

Adding a grammar row is a contract change and ships with a plant in
`node tools/verdict.mjs --selftest`, which runs first in CI so the door is never
trusted unwatched. The two known-bads the contract requires live at
`tests/fixtures/verdict/silent_exit_zero.mjs` (prints nothing, exits 0) and
`tests/fixtures/verdict/vacuous_green.mjs` (well-formed verdict counting zero);
the assertion must fail on both.

**A step that never runs never reaches the door**, so `node
tools/workflow-lint.mjs` reads `.github/workflows/*.yml` as text and refuses a
step with no `run:`/`uses:`, and any **duplicate key at any mapping level** —
top-level keys, job IDs, job keys, step keys, `with:` blocks. YAML resolves
duplicates last-wins silently, and a parser has thrown that evidence away
before you can check it.

**It reads a CLOSED set of YAML forms, and an unknown form is refused by name**
— file, line, and the text — never treated as "nothing here". That is the same
call `verdict.mjs` makes about a grammar it does not speak, and it is the safe
direction: an unknown form silently skipped is how a duplicate key gets through
a duplicate-key checker. **The cost is stated rather than discovered: the day
someone writes a legal form this linter has not learned, CI goes red until it
learns it.** Anchors, aliases and tags (`&a`, `*a`, `!tag`) are refused on
purpose — an alias can expand into a mapping whose keys the linter would never
see. **Whether this should instead be a real YAML parse is an open dependency
question for Constantine** (this tree has no dependencies, and `linkcheck.mjs`
enforces that by refusing bare specifiers); the refusal is what makes the gap
loud in the meantime.

## Plants and the same door (`tools/doorplant.mjs`)

Every `--selftest` corpus in `tools/` is one mechanic: a known-bad is written as
FILE BYTES into a copy of this checkout, the tool is run whole from that copy,
and the run must fail *by the red that plant names*. `doorplant.mjs` is the only
home of that mechanic; the tools supply the plants and the reds.

```bash
node tools/doorplant.mjs --selftest   # the harness's own door — seconds, no browser, no port
node tools/plantsites.mjs --check     # every plant's find-string still resolves — under a second
```

Both run on every pull request in `dev-preview.yml`'s `preview` job, because a corpus that has
stopped being able to arm is green for the wrong reason and nothing else notices.

**Plants are authored with `\n`, and line endings belong to the CHECKOUT, not to
the plant.** The committed blobs are LF and Linux CI checks out LF, but a Windows
checkout under `core.autocrlf=true` — the Git-for-Windows system default — has a
CRLF working tree. An exact byte match on a **multi-line** find-string can never
succeed there. Until 2026-09-17 that made `node tools/startup-gate.mjs
--selftest` print `SELFTEST RED — 2 plant(s)/edge(s) failed` on Windows and green
in CI, and both failures read `PLANT SITE DRIFTED` — the same words real drift
produces, about two sites that had not moved. Single-line plants were unaffected,
which is what made it look arbitrary. `doorplant` now re-expresses each plant in
the target file's own line ending before matching and writes the replacement back
in that ending; `plantsites.mjs` already compared LF-normalised views, so this is
the same rule at the stage that edits bytes.

**So do not "repair" a drifted plant by spelling `\r\n` into its find-string** —
that is a plant which only arms on Windows, and it will read as drifted the next
time anyone runs the corpus on Linux. Author `\n` and let the harness translate.

`PLANT SITE DRIFTED` still means exactly one thing: the site is absent in the
file's own ending **and** exactly as authored, so the plant never armed and the
corpus is proving less than it claims. It is a hard red, never a skip. The known
backlog of genuinely drifted sites is pinned in `tools/plantsites-baseline.json`,
and `--check` fails in both directions — a site that starts resolving again must
be recorded in the same change, or the freed slack hides the next regression.

**Verifying a line-ending claim: count bytes, not lines.** Git Bash's
`grep -c $'\r$'` reports every line of an LF file as matching, so it cannot tell
the two apart. Ask Node instead:

```bash
node -e "const b=require('fs').readFileSync(process.argv[1]);let cr=0,lf=0;for(const c of b){if(c===13)cr++;if(c===10)lf++}console.log('CR',cr,'LF',lf)" styles/kit.css
```

## Receipts: nothing is promoted without one (`tools/receipts.mjs`)

Every merged pull request must be named by an entry in
[CHANGELOG.md](CHANGELOG.md), or by a `changelog.d/` fragment build-stamp has not
folded yet, before that work is promoted from `dev` to `review`.
The changelog you can read inside the game is a projection of that file (#189),
so a merge with no receipt is missing for a **player**, not only for the
repository.

```
node tools/receipts.mjs --check              # origin/test..HEAD — the promotion
node tools/receipts.mjs --check --since dev  # any other range
node tools/receipts.mjs --check --pr <N>     # a pull request head: #N itself has a
                                             # receipt fragment, changelog.d/<N>.md
node tools/changelog-fragments.mjs --check   # every fragment is one-line receipt bullets
node tools/receipts.mjs --check --pr auto    # the same, N from GITHUB_EVENT_PATH / GITHUB_REF
node tools/receipts.mjs --selftest           # the known-bad corpus
```

`.github/workflows/receipts.yml` runs the selftest and the range check on every
push to `dev`. The range is bounded at the promotion target on purpose: the
question is never "does every merge in history have a receipt" — the
changelog's own header records which stretch is deliberately unreconstructed —
but "is *this* promotion complete", asked while the answer can still be acted
on. On a pull request into `dev` it runs the selftest and `--check --pr auto`
instead, which judges only that pull request's own number: the range there
would be about merges the author did not make, but a pull request with no
receipt of its own is the author's to fix, before merge.

The tool checks **coverage**, not truth: whether an entry exists naming each
merged pull request. Whether the prose is accurate is not machine-checkable.
On `--pr` the pull request's own receipt must be a well-formed fragment; one written
straight into `CHANGELOG.md` fails, because it conflicts with every other open pull
request each time the stamp moves `dev`. A fragment carries no stamp the gate reads:
build-stamp writes the build it shipped in. Older receipts' ordinals belong to
`tools/about-changelog.mjs`, which owns the file's shape. If CHANGELOG.md ever
yields no pull-request references at all, that is this tool's own syntax having
moved out from under it, and it exits **2 (harness could not run)** rather than
reporting every merge as unreceipted.

**Writing one.** Add `changelog.d/<N>.md` holding one receipt line, a top-level
bullet that links the pull request, with no stamp
([changelog.d/README.md](changelog.d/README.md)). Do not edit `CHANGELOG.md` or the
generated module. After the merge, build-stamp folds the fragment into the newest
date group, stamps it with the real build and deletes it
(`tools/changelog-fragments.mjs`, `tools/build-stamp.mjs`). Two pull requests with
fragments add different files, so they merge one after the other with no conflict
(`tests/changelog-fragments.test.mjs`). A
receipt for already-landed work keeps the ordinal **as committed at that merge**,
which build-stamp does not change except for the pull requests in the push it
handles.

**Pending receipts in the order check.** `tools/about-changelog.mjs --check-order`
runs with `--pending auto` on a pull request into `dev` and on a push to `dev`
(`tests.yml`). A pending receipt is one whose pull request is the event's own, or
landed in the push, and whose stamp build-stamp has not yet re-pointed. Its shape is
still checked, a bullet, a link and a well-formed stamp of this release, but it is
left out of the order comparisons, and each one prints a NOTE. On `test`, `release`
and `main` the order is strict.

## The four layers (dependencies point down only)

```
src/ui/       renders model state, dispatches player intents  (DOM lives here ONLY)
src/engine/   generic interpreters + seeded procedural systems (headless)
src/model/    schemas, registries, formulas, validation, state (headless)
src/content/  pure data — every card/status/enemy/relic and every tuning number
```

`tests/layering.test.mjs` enforces that `src/engine/`, `src/model/` and `engine/` import nothing from `src/ui/` or `src/main.js` and use no browser globals; `src/ui/strings.js` and `src/ui/sha256.js` are one-line shims over `src/model/strings.js` and `src/model/sha256.js`, so the rules layer can use them. It also checks layer rank (`docs/ARCHITECTURE-MAP.md`, *Layer rank*): a relative import may not point to a higher rank, and today's inversions sit in a shrinking `KNOWN_INVERSIONS` list that fails on any new one and on any entry that no longer occurs.

Rules that keep this honest:

1. **No entity ids in engine/model.** There is no `if (status === 'bleed')`
   anywhere below `src/content/`. If you need new behavior, either compose it
   from the existing primitives (opcodes/formulas/triggers/status model) or
   extend a closed set — which is an engine PR with SPEC + ENGINE-API updates.
2. **All content is schema-validated** at boot (dev banner + console) and by
   test 15. Unknown fields, dangling ids, unknown opcodes all fail loudly.
3. **Every number a player sees comes from the engine** (`previewCard` /
   `previewIntent`). The UI never does math.

### UI models, components, and screen hosts

The detailed contract and migration sequence live in
[docs/COMPONENT-MODEL-ARCHITECTURE.md](docs/COMPONENT-MODEL-ARCHITECTURE.md).
For migrated slices, keep these responsibilities separate:

- `src/ui/models/` owns immutable, serializable, DOM-free presentation records.
- `src/ui/components/` renders those records and owns semantic markup and
  accessibility attributes.
- `src/ui/screens/` projects game state, owns lifecycle, and translates semantic
  commands into domain actions. It does not duplicate extracted markup.
- Reusable interaction binding goes in `src/ui/behaviors/` when a migrated
  slice first needs it (the folder does not exist yet); callbacks do not live
  inside models.

Menu and Armoury are the reference implementations. Keep public entry points
compatible while migrating a vertical slice; do not bulk-move unrelated code.

### Armoury configuration and documentation

The current player contract is summarized in
[`docs/ARMOURY-LAYOUT-BRIEF.md`](docs/ARMOURY-LAYOUT-BRIEF.md); stable rendered
names and selectors live in
[`docs/ASSET-COMPONENTS.md`](docs/ASSET-COMPONENTS.md). The reusable semantic
model IDs remain in [`docs/COMPONENT-CATALOG.md`](docs/COMPONENT-CATALOG.md).

- Author view labels, pane composition, ratios, snap stops, compact thresholds,
  List/Grid defaults, comparison presentation, and card-class capabilities in
  `games/ashenspire/content/armouryUi.json`. Run the content build; never hand-edit
  `src/content/generated/armouryUi.js`.
- The persisted view keys remain `grid`, `rack`, and `hybrid` for save
  compatibility, but their player-facing labels are **Character**,
  **Inventory**, and **Hybrid**. Do not expose the compatibility keys as UI
  names.
- `equipSlots.csv` and the loadout ladder own equipment group order, position
  count, labels, short codes, lock state, and socket identity. Renderers iterate
  those records; they must not branch on Right Hand, Left Hand, Armour, or a
  fixed number of positions.
- `layout.equipment.compactList` owns occupied-row thumbnail and full-inspection widths. Scale the
  complete equipment card for a thumbnail; do not crop its text. Inspect is read-only, beside the
  list on desktop and a separate mobile view with Back.
- `layout.cardClasses.armamentItem` owns read-only armament disclosure (`holdAction: false`)
  and inline comparison. First touch opens details; Equip/Move/Unequip require a named button
  and an explicit destination. Make active is separate from selecting or replacing a position.
  Other inventory classes retain `inventoryItem.holdAction` and the shared hold lifecycle.
- In combat, never mutate `run.loadout` from the Armoury. Prepared-set changes
  dispatch `swapArmament`; item replace/move/unequip actions dispatch
  `changeEquipment`. Both are player-turn-only, pay the authored equipment
  action price, and let the engine reconcile cards, resource vessels, Poise,
  events, and the persisted combat snapshot atomically.
- Armaments, Inventory, Cards, and Stats follow the Folding Tray contract
  ([docs/TRAY-COMPONENTS.md](docs/TRAY-COMPONENTS.md)); the Armoury screen
  (`src/ui/screens/equipment.js`) draws them itself and keeps sizes through
  `TraySizeService` — `trayModel`/`renderTray` are used today only by the
  combatant inspector.
  Folding collapses to the standard header without erasing the remembered
  expanded size. Sort controls and resize handles exist only while expanded
  and only when that tray model declares the corresponding capability.
  Armaments is currently non-resizable; Inventory also disables height resizing
  while it fills the Inventory-view pane.

After an Armoury contract change, update the JSON registry, Markdown catalogs,
interactive catalog description, GDD/SPEC, and changelog in the same change.
Run at least:

```bash
node tools/content-build.mjs --check
node tools/ui-components.mjs --selftest
node tools/attic/tray-components.mjs
node tests/run-node.mjs
```

Cold-boot startup changes additionally run the rendered input contract and its
same-door known-bad corpus:

```bash
node tools/startup-gate.mjs
node tools/startup-gate.mjs --selftest
```

Changes to the in-run Load door (`confirmSlotLoad`, `resumeRun`) run the real
Quick Menu → Load path: a newer-build slot must be refused with the run kept,
a fight abandoned mid-combat must reload at turn 1 with the same HP, opening
hand and deck, and a refused load from the in-run overlay's quick navigation
must return focus to that overlay's launcher:

```bash
node tools/slot-load-door.mjs
node tools/slot-load-door.mjs --selftest
```

Changes to a flask menu (combat's Potions list, the map's Potions control in
`components/runPotions.js`, the run HUD's room-rail icons) or to how the map
reads "Use flasks outside combat" run the real menus in Chromium: what each
offers must equal `flaskActionPlan` for the Crimson and Azure flasks and the
carried potions, every map Potions choice must do exactly that action, a
Potions action and a setting change must be saved and survive the map's
remount with the selected destination kept, and the world atlas must not remount for that setting. Its
`--selftest` plants nineteen known-bads, each in its own copied tree
(`--shard i/n` runs part of them). They run in `ci.yml`'s *every flask menu in
a real browser* and, in two shards, *flask-menu known-bads in a real browser*;
`tools/flask-action-contract.mjs`
keeps the Node half (the pure plan and the map model):

```bash
node tools/flask-menu-probe.mjs            # --only persistence|dispatch|plan
node tools/flask-menu-probe.mjs --selftest
```

Exact combat-save changes additionally run the real Save / Save and Quit /
Load-review path at desktop and phone sizes, plus its copied-tree known-bad
corpus:

```bash
node tools/attic/combat-save.mjs
node tools/attic/combat-save.mjs --selftest
# after the one authorized artifact regeneration:
node tools/attic/combat-save.mjs --artifact --screenshots
```

## HUD layout tokens (`content/hud-layout/<form-factor>.json`)

The combat HUD's tunable look — text shadows, panel backing, details-panel type,
the tools row's span and backing, the header HP cap, and small px offsets — is a
fixed set of `--hud-*` custom properties, one JSON file per form factor
(`mobile`, `tablet`, `desktop`, `widescreen`). The contract, the token table and
the form-factor thresholds are in [docs/hud-layout-tokens.md](docs/hud-layout-tokens.md);
the allowlist and validators are `tools/hud-layout-tokens.mjs`.

```
node tools/hud-layout-css.mjs --write   # validate the four files, write styles/hud-layout.generated.css
node tools/hud-layout-css.mjs --check   # exit 1 when the committed stylesheet is stale (tests/run-node.mjs runs it)
node tools/hud-layout-css.mjs --merge ~/Downloads/<ff>.json …   # merge studio exports into the content files, then regenerate
```

To take a studio change into the game: **Export CSS JSON** in the HUD Component
Studio, then `node tools/hud-layout-css.mjs --merge ~/Downloads/<ff>.json …` (one
or more exported files), then rebuild. `--merge` validates every file first and
writes nothing if any is refused; an exported value wins, and tokens the export
does not carry are kept.

`tools/launch.mjs` runs `--write` before bundling. Edit the JSON (or export it
from the HUD Component Studio and `--merge` it), never the generated stylesheet. A token left
out of a file keeps its default, and the defaults reproduce the pre-pipeline
look; tokens whose consumers used different literals default to `initial`, so
each consumer's `var(--hud-…, <old literal>)` fallback applies. Length tokens
are CSS lengths under the page's `--ui-zoom` (they are not divided by it).
`<html data-form-factor>` is written by `applyUiScale` in `src/main.js` from
`balance.ui.uiScale.formFactor`.

## Game profiles (`games/ashenspire/`, `engine/modules/<id>/`)

The Core game profile is JSON, not code. `games/ashenspire/game.json` is the
default profile's author; `presets/` (`core.json`, `current.json`), `bundles/` and
`packs/` (the base-card pack is `packs/base-cards/`) hold the rest. Each engine
module is one folder, `engine/modules/<id>/`, with its `module.json`,
`defaults.json`, `settings.schema.json` and `guide.md`. The profiles are resolved
against the modules and the pack, and the result is locked in
`games/ashenspire/game.lock.json`: a hash per profile. The lock and the
generated modules are output. Edit the JSON, never them.

```
node tools/game-config.mjs validate   # resolve games/ashenspire/game.json; exit 1 on an error (the default command)
node tools/game-config.mjs build      # write src/content/generated/gameProfiles.js, game.lock.json and baseCards.js
node tools/game-config.mjs check      # exit 1 when gameProfiles.js or game.lock.json is stale
node tools/base-cards.mjs [--check]   # the base-card pack alone: packs/base-cards → src/content/generated/baseCards.js
node tools/hud-layout-css.mjs --write # content/hud-layout/*.json → styles/hud-layout.generated.css (see above)
```

`node tools/launch.mjs --build-only` already runs `game-config build` and the
HUD layout step before it bundles, so a build from a clean checkout is current.
Use `game-config check` to see whether the generated files are stale without
rewriting them. The engine export (`docs/ENGINE-EXPORT.md`) reads these tables too.

### Edit Core range and movement

The range contract is [Optional engagement, Advance and Throw](docs/design/RangeAdvance.md).
Use these source locations when changing it in Visual Studio:

| Change | Source |
|---|---|
| Default toggle, Advance price, Reach bonus or Throw penalty | `games/ashenspire/content/fixCoreMechanics.json`, `range` |
| Weapon coverage and Throw property | `games/ashenspire/packs/core/gear.json` |
| Player movement cards | `games/ashenspire/packs/core/cards.json` |
| Enemy starting range and paid closing move | `games/ashenspire/packs/core/characters.json` and `enemyCards.json`; conversion helper `tools/lib/core-range-content.mjs` |
| Pair distance, route quote and receipt validation | `src/model/combatEngagement.js` |
| Runtime payment, committed source and reaction context | `src/engine/combatEngagement.js` |
| Conditional follow-up targets and shared action payment | `src/engine/combatRangeLineage.js` |
| Saved action and trigger validation | `src/model/combatReactionState.js`, `src/model/combatRangeLineageState.js` |
| Selected-card route controls | `src/ui/models/CombatRangeActionModel.js`, `src/ui/components/combatRangeAction.js`, `styles/combat-range-action.css` |
| Quantified Precision/Evade tags and concise face copy | `src/model/cardBonusTags.js`, `src/model/cardFaceText.js` |

After editing authored data, run `node tools/content-build.mjs` followed by
`node tools/game-config.mjs build`. Range settings apply to new runs; an active
fight uses its saved policy and accepted action receipts. Keep price formulas
in the shared planner so solo play and displayed choices agree.

## Reword the interface (one file: `games/ashenspire/content/uiStrings.csv`)

Every sentence a screen says is a row in `games/ashenspire/content/uiStrings.csv`, and a
screen asks for it by id:

```js
import { t, UiFullText, tTip } from '../strings.js';
t('reward.continue')                         // the control's own words
t('reward.cinders.title', { amount: 40 })    // {tokens} come from the caller
UiFullText('reward.blocked.storage')         // the sentence it means
tTip('reward.skip')                          // the tooltip a small face gets
```

Three authored forms per id, never a runtime guess between them: `short` is
what the control wears, `full` is the sentence it means, `tip` is the tooltip
title. A blank cell means "this id has no such form", and asking for it throws
by name — an empty button is the defect this prevents. `extends` fills only the
cells a row leaves blank, so `reward.skip` is the house Skip with one sentence
changed.

Rewording the game is then a spreadsheet edit and a rebuild, touching no code:

```bash
node tools/content-build.mjs      # csv → src/content/generated/uiStrings.js
node tools/uistrings.mjs --check  # the ratchet, below
node tests/run-node.mjs           # tests/ui-strings.test.mjs holds the rules
```

**The migration is a one-way street.** Most screens still hold their own
sentences; `tools/uistrings.mjs` counts what is left, per file, against
`tools/uistrings-baseline.json`, and `--check` fails in BOTH directions — a
file that grew a hardcoded sentence, and a file that migrated one without
recording it (an overstated baseline hides the next regression in its slack).
A screen you migrate ends with `node tools/uistrings.mjs --write-baseline` in
the same commit. `tests/run-node.mjs` runs `--check` as rung 99 (and
`--selftest` as rung 98), so the `core suite` job of every pull request fails on
drift. Before that nothing ran it, and from 2026-09-17 to 2026-10-02 about 230
sentences landed in code across 24 files without anyone seeing the red. Never
regenerate the baseline to cover a file that GREW: move the sentence to a row.

## Add a card (one file: `games/ashenspire/content/cards/<class>Cards.json`)

The Herald, Reaver and Starseer pools, the armament cards, the colorless cards and the
corrupted cards are plain JSON (an array of rows, two-space indent), named for the export
they compile to: `heraldCards.json`, `reaverCards.json`, `starseerCards.json`,
`armamentCards.json`, `colorlessCards.json`, `corruptedCards.json`.
`src/content/cards/<class>.js` is only a shim over the compiled
`src/content/generated/cards/<name>.js`; do not author there. Add the row, then compile
(`node tools/launch.mjs` does it for you; by hand: `node tools/content-build.mjs`) and commit
the regenerated file. Design notes that used to be comments in the JS live in
`games/ashenspire/content/CONTENT-NOTES.md` under "Cards", keyed by card id. JSON has no comments, no
shared constants and no functions, so write a repeated value out in full. The builder
pool `rogue.js` holds functions and stays JS: author it in the JS file.

```json
{
  "id": "moonSlash", "name": "Moon Slash", "class": "reaver", "rarity": "common",
  "cost": 1, "type": "attack", "keywords": [], "icon": "progression",
  "effects": [
    { "op": "damage", "target": "enemy", "amount": 6 },
    { "op": "applyStatus", "target": "enemy", "status": "weak", "stacks": 1 }
  ],
  "textTemplate": "Deal {damage} damage. Apply {weak} Weak.",
  "upgrade": { "effects": [
    { "op": "damage", "target": "enemy", "amount": 9 },
    { "op": "applyStatus", "target": "enemy", "status": "weak", "stacks": 2 }
  ] }
}
```

Then add its id to the class `cardPool` in `games/ashenspire/content/classes.json` if it
should appear in rewards. Notes:

- `{damage}` tokens bind to effects **in order**; repeats are `{damage.2}`.
  `applyStatus` binds under its **status id** (`{weak}`). A literal number on a
  player-visible op without a token is a validation error.
- Powers whose stack count is invisible ("gain the power", not "gain N")
  use formula-valued stacks to opt out of the token rule:
  `"stacks": { "f": "add", "args": [1] }` — see Rallying Standard.
- `upgrade` is a partial override: present fields replace base ones;
  `keywords` replaces the whole list (that's how Kick Off+ drops Exhaust).
- `playIf` (optional predicate) gates the play itself, read against the aimed
  enemy (Lunging Thrust: `{ "p": "atRange", "range": "reach" }`). Conditions on
  stance or status read `"snapshot": "beforePlay"` so the card's own stance change
  or first hit cannot decide them (SPEC §3.6, §4.8b).
- `onTurnEndInHand` (optional effect list) fires at the player's turn end for
  each copy still in hand, before the hand is discarded — Guilt's
  `[{ op: 'loseHp', target: 'self', amount: 1 }]`. Fires in
  combat. Its numbers bind to the card's text template after `effects`
  (Guilt's text says `{loseHp}`).

## Add a status (one file: `games/ashenspire/content/statuses.json`)

Statuses are plain JSON (an array of rows, two-space indent).
`src/content/statuses.js` is only a shim over the compiled
`src/content/generated/statuses.js` (plus the derived rows in
`combatStatusRules.js`); do not author there. Add the row, then compile
(`node tools/launch.mjs` does it for you; by hand: `node tools/content-build.mjs`)
and commit the regenerated file. Design notes that used to be comments in the JS
live in `games/ashenspire/content/CONTENT-NOTES.md`, keyed by id.

```json
{
  "id": "frostbite", "name": "Frostbite", "icon": "frost",
  "stackMode": "unique", "decay": "onConsume",
  "modifiers": { "damageTakenMult": 1.3 },
  "tooltip": "Takes 30% more attack damage until consumed."
}
```

The engine interprets `stackMode` (add/refresh/unique), `decay`
(none / perTurnEnd / {duration:n} / onConsume), build-up `meter`s
(max, growthMult, onFill effects), stat `modifiers`, and trigger `hooks`.
Bleed, Crimson Blight, and Staggered are all plain data here — test 17 proves a
brand-new status needs zero engine changes.

## Add a relic (`games/ashenspire/content/relics.json`, plus one node for its combat trigger)

Relics are plain JSON (an array of rows, two-space indent). `src/content/relics.js`
is only a re-export of the compiled `src/content/generated/relics.js`; do not
author there. A relic row holds its identity, rarity, run-system `passives` and
the one `textTemplate` that describes the whole relic. Add the row, then compile
(`node tools/launch.mjs` does it for you; by hand: `node tools/content-build.mjs`)
and commit the regenerated file.

```json
{
  "id": "whetstoneFragment", "name": "Whetstone Fragment", "rarity": "common", "icon": "weight",
  "passives": { "poiseThresholdAdd": 1 },
  "textTemplate": "Your first attack each combat deals {damage} extra damage. Poise threshold +1.",
  "flavor": "Worn smooth by a thousand blades."
}
```

A relic's COMBAT behaviour is not in the row: since plan phase 2 `validate.js`
refuses `triggers` on a relic. They are a property rule that shares the relic's
id — a `property` node row in `games/ashenspire/content/nodes.csv`, its triggers under that
id in `games/ashenspire/content/nodeEffects.json`, and a `relic,,<id>,<id>` line in
`games/ashenspire/content/tagging.csv` (see `forsakenMedallion` in all three). The relic's
`textTemplate` is checked against both halves. Design notes that used to be
comments in the JS live in `games/ashenspire/content/CONTENT-NOTES.md`, keyed by id.

A flask is added the same way in `games/ashenspire/content/flasks.json`, and a stance in
`games/ashenspire/content/stances.json`.

## Add an enemy (one file: `games/ashenspire/content/act<N>Enemies.json`)

```json
{
  "id": "gildedKnight", "name": "Gilded Knight", "hp": [40, 44], "poiseMax": 18, "art": "♞",
  "moves": {
    "thrust": { "intent": "attack", "damage": 10, "weight": 55, "maxConsecutive": 2 },
    "parry": { "intent": "block", "block": 9, "weight": 45, "maxConsecutive": 1 }
  }
}
```

Then `node tools/content-build.mjs` (launch does it). `src/content/enemies/act<N>.js` is a
re-export, not a place to author; the design notes that were comments in it are in
`games/ashenspire/content/CONTENT-NOTES.md`. The pack rows are converted from these files by
`tools/enemy-decks-convert.mjs`.

Add it to an encounter in `src/content/encounters/act<N>.js` so it can appear.
Special moves: `delay: { turns, whileCharging }` makes a telegraphed
delayed attack (Held Blade pattern — Stagger cancels it); `locked: true` +
`phases[].unlockMoves` gates moves behind HP-threshold phase changes.

## Add an event (`games/ashenspire/content/events.json`, plus its choice ids)

Add one object to the array in `games/ashenspire/content/events.json` (JSON, so quoted keys; then
`node tools/content-build.mjs`, which launch does). `src/content/events.js` is a shim, not a
place to author.

```js
{
  id: 'testShrine', name: 'Test Shrine', art: '🕯',
  text: 'A quiet shrine offers a choice.',
  choices: [
    { label: 'Pray (heal 10% max HP)',
      effects: [{ op: 'heal', target: 'self', amount: { f: 'percentMaxHp', of: 'self', pct: 10 } }],
      resultText: 'You are mended.' },
    { label: 'Leave', effects: [], resultText: 'You leave it be.' },
  ],
}
```

Events fire on `?` (Unknown) map nodes. `effects` are the **same DSL** as cards,
but run-level (SPEC §3.4): `addCinders`, `addRelic {random?|id}`,
`removeCardFromDeck`, `upgradeCard {random?}`, `loseMaxHpPct`,
`startCombat {encounterId}`, plus `heal`/`damage`/`addCardToDeck`. `requires?`
(e.g. `{ cinders: 50 }`) gates a choice; a `startCombat` effect hands control to
the combat orchestrator after `resultText` shows. Nothing to register — every
shipped event is reachable via Unknown nodes — except its **choice ids**: add
`"testShrine": ["pray", "leave"]` to `games/ashenspire/content/eventChoiceIds.json`, one
durable id per choice in order. `eventChoicesWithHistory` needs
`eventChoiceIds[event.id]` to be the same length as `choices`; if it is not, the
event offers no choices at all. A choice that needs an earlier choice in the run
goes in `eventChoiceHistoryRequirements.json` (one slot per choice, `null` for
none); an event that should wait for one goes in `eventHistoryRequirements.json`.
Design notes that used to be comments live in `games/ashenspire/content/CONTENT-NOTES.md`
under "Events".

A **quest chain** is a sidecar beside the events: list its steps and completing
choices in `games/ashenspire/content/questChains.json`, and name each step's speaker in
`games/ashenspire/content/eventSpeakers.json`. A speaker is a row in `games/ashenspire/content/speakers.csv`
(`id,name,portraitKey`; the key names existing art, and a blank key shows the
name plate). A chain's steps open in the dialogue screen, one beat per
blank-line paragraph of the event's `text`. Both event screens commit a choice
through `commitEventChoice` (`src/engine/quests.js`); do not call
`executeRunEffects` and `recordEventChoice` separately, or completion is
skipped. `node --test tests/quest-dialogue.test.mjs` covers the door, the
validation refusals and the dialogue model.

> Each walkthrough above is **validation-checked**: add the snippet and run the
> suite — test 15 (content validation) rejects unknown fields, bad enums,
> dangling ids, out-of-set opcodes/formulas/predicates, and unbound template
> tokens. All six types (card, status, relic, enemy, encounter, event) are
> confirmed to validate from these exact examples.

## Reference — the closed sets (extend = engine PR)

| Set | Where defined | Contents |
|---|---|---|
| Combat opcodes | `model/schemas.js` `COMBAT_OPCODES` | damage, block, gainPoise, gainWard, dodgeRoll, applyStatus, removeStatus, draw, discard, exhaust, addCard, gainEnergy, restoreMana, restoreStamina, loseHp, heal, shuffleDiscardIntoDraw, enterStance, poiseDamage, stagger, arcaneBuildup |
| Run opcodes | `RUN_OPCODES` | addCinders, addCardToDeck, removeCardFromDeck, upgradeCard, addRelic, addFlask, addFlaskCapacity, loseMaxHpPct, startCombat, swapClass, refillFlasks |
| Targets | `TARGETS` | self, enemy, allEnemies, randomEnemy, player, owner, ally, otherEnemies |
| Formula ops | `model/formulas.js` `FORMULA_OPS` | add, mul, percentMaxHp, missingHp, missingMana, stacks, energySpent, blockOf, hpOf, cardsPlayedThisTurn |
| Trigger events | `TRIGGER_EVENTS` | every bus event (ENGINE-API §7) + ownerTurnStart/ownerTurnEnd + hpBelowPct |
| Predicates | `PREDICATES` | inStance (`of`, `snapshot`, `idle`), atRange, hasStatus, hasBlock, hpBelowPct, firstCardThisTurn, firstAttackThisCombat, cardTypeIs, cardTagIs, everyNthCardThisCombat, random, eventIsAttack, hpDamagePositive, healPositive, manaPositive, eventSourceIsOwner, eventTargetIsOwner, eventStatusIs, skillLevelAtLeast, classLevelAtLeast, all, any, not |
| Relic passives | `PASSIVE_KEYS` | arBonus, drBonus, prBonus, poiseBonus, wardBonus, runeGainMult, eliteExtraCardReward, flaskPowerMult, revealUnknown, restHealMult, restDenied, powerCostReduction, poiseThresholdAdd, swapCostDelta, exposureBuildupMult, skillXpMult |
| Modifier keys | `MODIFIER_KEYS` | damageDealtMult, damageTakenMult, blockGainedMult, attackDamageAdd, blockAdd, skipTurn, retainBlock, blockCap, meterMaxGrowthDisabled |

Escape hatch: `src/content/scripts.js` (named functions callable as
`{ script: 'name' }` effects). Budget < 5% of content, each entry justified in
a comment. Current usage: **one** (Wondrous Draught — dynamic meta-selection
of other flasks' effect lists, which the DSL cannot reference).

## Add an SFX file (one file: `assets/sfx/<id>.ogg`)

Sound-effect ids automatically look for `assets/sfx/<encoded-id>.ogg`; for
example, the `cardPlay` cue looks for `assets/sfx/cardPlay.ogg`. The source app
loads that path directly, while the standalone bundler carries it through the
same `assetUrl()` seam used by art. No registration row is needed.

Use `SFX_MANIFEST` in `src/content/sfx.js` only when a cue needs a different
path or format. The first cue stays immediate and procedural while an unknown
file warms asynchronously; once that file is decoded, later cues use the
cached sample instead. A missing or unreadable file is cached as unavailable,
so every cue keeps the immediate synth. Decode failure logs the exact resolved
URL, making a bad asset diagnosable without delaying combat feedback. Run
`node tools/sfx-filename-convention.mjs` after changing this contract.

Combat cues (hit tiers, `playerHurt`, the turn stinger, draw/shuffle/discard;
D48 in docs/FINISH.md) reach `sfx.play` through `src/ui/fx.js`: the paced
timeline per beat, `playEventCues` for instant playback and a fresh fight's
opening (a boss fight's waits for its name splash to close);
`playEventCues` stings once per turn. `node --test tests/sound-tiers.test.mjs`
covers them, including the opening turn;
`node tools/attic/sound-opening.mjs` (hand-run, real Chromium) mounts a fresh fight,
a remounted one, and a fresh boss fight behind its splash
(`?shot=boss&shotBossHold=0` lets the splash close).

## Performance (SPEC §9 M4)

Combat feedback is **CSS-driven**: JS only toggles short-lived classes and
appends floating numbers/banners that self-remove after ≤320 ms (`src/ui/fx.js`),
staggered `STEP_MS` apart and skippable on click. Paced combat playback
(`playTimeline`) is `setTimeout`-driven beat by beat. The JS loops and timers
are:

- `requestAnimationFrame` loops that stop when their motion ends: the
  hold-to-confirm progress (`src/ui/components/holdconfirm.js`), map camera
  glides (`mapboard.js`, `localMapCamera.js`), frame sequences
  (`src/ui/presentationSequence.js`) and combatant effect layers
  (`playCombatantEffectLayers`, `src/ui/combatantEffectLayers.js`);
- the opening's `tick` (`src/ui/screens/prologue.js`), a `requestAnimationFrame`
  loop that runs every frame while the prologue is mounted, paused or not;
- timers: the gamepad poller (`src/ui/input.js`, only while a controller is
  connected), the music scheduler
  (`src/ui/audio.js`), and a 2 s poll for fullscreen state
  (`hudQuickSettings.js`). Ambient title effects (embers, gold
glow) are pure CSS and honor `prefers-reduced-motion` (`styles/ui.css`).
Rendering-quality options and phone measurements are in
[docs/MOBILE-PERFORMANCE.md](docs/MOBILE-PERFORMANCE.md).

## Input — keyboard + gamepad (SPEC §7.3)

`src/ui/input.js` adds a focus cursor over interactive elements (arrow keys /
D-pad / left stick move it spatially; Enter / A activate — via `dispatchEvent`
so SVG map nodes work too) plus the gamepad poller. `cursor` actions activate
the focused element; `key` actions (Cancel/Menu/End-turn) dispatch the same
synthetic keys the screens already listen for, so a controller reuses every
existing keyboard handler with no per-screen rewrite. Which pad button drives
each action is rebindable in the overlay's **Controls** tab
(`src/ui/screens/controls.js`), persisted to `meta.settings.bindings`.

## First-run tutorial — the reachability probe

`src/ui/components/tutorial.js` positions its spotlight and bubble in the veil's
**local** coordinates via `anchorLocalBox()` (`src/ui/fx.js`) — never raw
`getBoundingClientRect()` offsets, which are post-`--ui-zoom` pixels and land at
`offset×zoom` when written back as inline `left`/`top`. That mistake once put
both of the tutorial's buttons below the fold at 1920×1080, and since `finish()`
is the only writer of `seenTutorial`, the veil came back on every reload.

`node tools/tutorial-reach.mjs` is the check: real headless Chromium at eight
viewports (zoom 0.62 → 1.70), advancing each step with **real mouse clicks at
real screen coordinates**, plus the two exits that need no geometry — Escape,
and a veil that lets board clicks through (`pointer-events: none`). It also
walks the real first-run path (startup gate, slot picker, character creation)
and, after a reload, reads `seenTutorial` back from durable storage. Run it
after any change to the tutorial, to `--ui-zoom`, or to the combat board's
layout; it prints the boundary of what it did not cover. `--only` takes a comma
list of cases (viewport names, `resize`, `first-run`); `tutorial-reach.yml`
runs the whole sweep as three such shards on every push to `test` (and on
dispatch), not on a pull request into `dev`.

## Character creation — the short form (D26)

The creation screen's default view is **starting stats and starting armaments,
nothing else**. Every entry has a **FACE** (its name and its number, no prose),
a **REVEAL** one tap down (the authored sentence plus what the tables derive),
and — for a derived stat — a **RECEIPT** at the foot of the reveal (the
arithmetic, `statProjection`'s own string). Vocabulary and the tier field:
`src/model/disclosure.js`; the read model: `src/model/creationBrief.js`; the
renderer both this screen and the combat frame use: `src/ui/components/disclosure.js`.

**Which entries are short is DATA.** Each row carries its own
`disclosure: 'face' | 'reveal'` — attributes in `src/content/attributes.js`,
derived stats in `derivedStats.js`'s `presentation` block beside the rule each
describes. There is no list in any screen of which stats are "simple"; move a
row's tier and the screen moves with it.

`CHROME=/usr/bin/chromium node tools/creationbrief.mjs` is the check: the
tables imported through the real content door for the expectation, the app
served and booted in headless Chromium at `?shot=customize` for the
observation, faces clicked. `--selftest` plants each known-bad in its corpus as
file bytes in a copy of this tree and re-runs the whole tool against each.
**The corpus is not listed here.** This paragraph said "five known-bads" and
named them while the corpus stood at ten, and the count rotted without anyone
editing a line — a second copy of a fact nothing keeps in sync. The plants, what
each is aimed at, and what the green does NOT cover are printed by `--selftest`
itself; read them there.

### Character-creation component catalog

Open `?shot=components` on a served checkout to see the Class, Attributes,
Equipment, Feats, Spells, and Review sections as interactive reference specimens.
The catalog moves the production panels into labeled folios; it does not keep a
second copy of their markup or content. Select **Assign Points** to inspect its
live dialog and refusal states. `node tools/character-creation-check.mjs`
drives the player flow's stats step at desktop and 390×844 mobile sizes:
Standard and Assign points for every class, with the Hand and Draw chips
checked against the hand a solo fight deals. It does not visit the catalog.

Every folio has a direct `#folio-<component-id>` link. The new page heading,
panel, choice tile, material/trim/body layers, navigation, and canonical feat
browser are mounted through `src/ui/catalog/creationSpecimens.js` using their
production renderers. Feat inspection grants nothing with the current allowance
of zero. `node tools/attic/character-creation-components-qa.mjs --out /tmp/creation-components`
captures each registered specimen at desktop and phone widths and checks DOM
identity, layout fit, runtime errors, and interaction state. Add `--artifact`
to check the frozen `build/download/AshenSpire.html` build after integration.

## Shared Load / Quit confirmation

`node tools/confirmation-modal.mjs` drives Load and Quit Without Saving from
both Map and Combat through the real Quick Menu at 1200×730, 390×844, and
320×640. It verifies the themed
`alertdialog`, neutral initial focus, cancellation and launcher restoration,
one-layer Escape behavior over Settings, explicit commit, viewport fit, and
44px action targets, while capturing overflow plus console/network diagnostics.
Add `--selftest` for its seven-plant copied-tree known-bad corpus; add
`--artifact --screenshots` only after the serialized standalone build has been
regenerated from frozen source.

## Release checklist: saves across builds

- [ ] Set `behavior.discardOnNewBuild` to `false` in `content/config/ui/presentation/saves.json` (then `node tools/config-build.mjs`) before any public release. On (the dev default, owner 2026-11-18) a new build deletes old run saves at boot (run slots only; settings and the profile are kept) so players lose their runs on every update. `tests/save-wipe.test.mjs` fails on a `release` or `main` ref (`GITHUB_REF_NAME` / `GITHUB_BASE_REF`) while it is `true`; ci.yml runs on pushes to `release`.

## The build (`build/AshenSpire.html` and `build/download/AshenSpire.html`)

`node tools/bundle.mjs` emits the game to `build/`: every ES module bundled
into one classic `<script>` via a tiny per-module-closure runtime (so file://
has no module/CORS issue) and all CSS inlined. Since step 8e
(docs/EXTERNAL-ASSETS-PLAN.md) there are two shapes. With no flag it writes the
**pack shape**: `AshenSpire.html` with no media inside it, beside
`asset-base.json`, `packs/` and `objects/` (the high, light and common packs,
default tier high; `--light` carries light and common, default tier light;
`--external-art`, its old flag, is still accepted). `--single-file` writes the
**light single file**, `build/download/AshenSpire.html` by default: the light
tier's art (the fetched light pack; *The art release*) inlined as `data:` URIs,
no server, no external files.
`--mobile` is refused (the edition is retired). Re-run after any source change.
The pack-shaped folder plays by double-click too, as long as it stays together
(step 4): under `file://` the loader reads each
index from its `.js` twin through a `<script>` tag and checks the string
against the same pin, adds the "AS Lore" faces from the font sidecar as
`FontFace` objects (Chrome refuses a `file://` page's `@font-face` url()
loads), and draws sprites, backdrops and map tiles from the objects beside
the HTML; the score stays synthesized, as for any `file://` page.
`node tools/external-play.mjs --file` opens it that way in Chromium.
`node tools/launch.mjs --build-only` picks the flags for you (see *Run & test*).
The files are local build output, ignored by git on `dev`: of the build's own
outputs, a pull request commits none: `buildordinal.json` and the generated
changelog module are written on `dev` by build-stamp after the merge.
Generated content and config modules are committed as usual.

The browser tools that drive a built page (`--dist`, `--standalone`,
`--artifact`, and `tapsize`/`hudbars`, which always read `dist/`) ask
`buildPageUrl()` in `tools/browser.mjs` for the URL to open. A self-contained
single file opens over `file://`, exactly as before; a pack-shaped build (its
HTML carries a non-empty `ASSET_PACKS` pin, docs/EXTERNAL-ASSETS-PLAN.md step 3a on) is
served over local http from its own folder, because its indexes arrive by
`fetch`. It is served under `/<channel>/latest/`, the channel the same file
reads by double-click (`unknown` for `dist/AshenSpire.html`), so a served page
keeps the file's channel and debug state instead of reading as `dev` on
127.0.0.1. (`buildChannel()` honours `/unknown/` only on a loopback host). `ASHEN_BUILD_OVER=file` or `=http` forces either for a run;
`node tools/browser.mjs --selftest --serve-only` (check S, no browser, run by
`tests/browser-serve.test.mjs`) checks the helper.

## Balance & telemetry

`node tools/balance.mjs` regenerates [docs/BALANCE.md](docs/BALANCE.md): enemy
intent-DPS vs. HP sanity table, measured starting-deck DPS per class, and an
empirical Act-1 win-rate pass (the naive bot). The **Run History** screen
(Title → Run History) shows per-run outcomes and overall/per-class win rates —
the live win-rate telemetry the balance pass is tuned against. Re-run the harness
after any content or tuning change to catch regressions.

Every simulator fight is the live fight: `src/main.js` and the simulators
(`runsim`, `balance`, `measure-classes`) build a run's combat through
`src/engine/runCombat.js` (`createRunCombat` — hand rules, rating rules, swap
price and equipment start statuses from the profile's settings, `{}` for a fresh
profile) and settle it through `runCombatEnd`, which carries HP, Mana, Stamina
and flasks into the next fight. The bots choose from `tools/simbot.mjs`
(`affordableCards`: playable and affordable in Actions, Mana and Stamina, priced
by the engine's own `cardPlayCosts`), set a refused card aside and play on, and
concede a fight still open after 150 turns as a stalemate.
Between fights, `runsim` and `measure-classes` walk one run loop,
`tools/simrun.mjs` (`createRunLoop`: map path, events and their history,
shrines, rewards, drafts and the XP a fight pays), so `measure-classes --check`
can require every fight to open on runsim's state; only the fight bot is each
tool's own.
`node tools/balance.mjs --check` fails when docs/BALANCE.md is stale
(`tests/balance-doc.test.mjs` runs it); regenerate with
`node tools/balance.mjs > docs/BALANCE.md`. Both also fail when the hand-recorded
runsim reports in docs/balance-runs.md state a seat or boss multiplier that is
not the live `balance.seatTiers` / `balance.bossTiers` (`tools/balance-runs-check.mjs`,
`node --test tests/balance-runs-check.test.mjs`): re-run those reports after a retune.

`node tools/runsim.mjs [N]` goes further: it plays **whole seeded runs** (map
path → encounters → combats → rewards → shrines/events/ambushes → act bosses,
Acts 1–3) with the same greedy bot plus a simple pilot. Any crash is a real
integration bug; the win rate is a completability **floor**, not a balance
target (the bot can't pilot combos or curate a deck). Baseline at 100
runs/class on 2026-09-24, under the live rules (plan A1, simulator parity): Reaver
12, Starseer 1, Rogue 54, Herald 58 wins; zero crashes.

## M1 known deviations (tracked for M2/M3)

Frostbite is not on this list: it is CUT (SPEC §4.4, which carries the
falsifier), not deferred.

None open.

Resolved: **Warrior's Vow** enters a stance of your choice.
Its `enterStance` effect carries `choose: 'classStance'` instead of a fixed
`stance`; `cardChoicePlan` (engine/combat.js) offers every stance row whose `class` is the player's class (the card's
own class when the player's owns none, `model/cardChoices.js`), the play intent
answers it with `choice`, and a play without a legal choice is refused before
anything is spent. The combat screen asks through one dialog
(`ui/components/cardChoiceModal.js`); bots take the first option
(`tests/warriors-vow.test.mjs`).

Resolved: **Goreblood** no longer freezes Bleed as well as Poise. Bleed
thresholds are constant by design (#61), so `meterMaxGrowthDisabled` binds
only Poise, and the card text and tooltip say Poise only.

Resolved: **Guilt** is no longer inert. Since #1286 it loses its HP at the end
of each of your turns while in hand, through the card's
`onTurnEndInHand` hook (see *Add a card* above); the card text binds the amount.

## Dodge outcome presentation

Since 2026-10-05 only Evasive Guard rolls; the Dodge Roll card grants a flat Block, Poise and Ward (SPEC §12.1) and emits no dodgeRolled. The engine emits dodgeRolled once per resolved roll, into the event log only: the owner removed the dodge-result widget (the "Dodge succeeded / failed" receipt button, its result dialog, float and live announcement) the same day, along with `src/ui/components/dodgeReceipt.js` and the browser drive `tools/dodge-outcome.mjs` that asserted it. A success shows through its blockGained float and the dodge visual (`model/combatEffectEvents.js`).

Regression coverage: node tests/framework.test.mjs checks weight-class costs, deterministic outcomes, atomic resource refusal, stale activation and ordinary Block absorption.

### Mobile card interaction checks

Combat cards select before committing. A selected card retains its fan position and reveals above its siblings. Confirm using the shared hold duration/progress, a double-tap after selection, or a valid target tap/drop. A single extra tap does not play. Empty-field taps and Escape cancel; invalid/cancelled drags spend nothing. Test both a self skill and an enemy attack, including switching selection, at 320x568, 375x667 and desktop sizes.

Phone checks must include browser bars expanded/collapsed, full detail titles, and equipment explanations. Chromium mobile emulation cannot certify iPhone Safari fullscreen or audio. Unsupported fullscreen should explain Safari Share → Add to Home Screen. Volume sliders adjust game mix; device volume remains under the player's control.

Combatant overhead UI: `node tools/attic/combatant-overhead-qa.mjs` checks delayed touch/hover/focus explanations, inspection, and grounded geometry at desktop, phone, narrow, and landscape widths. Set `COMBAT_QA_URL` to the source preview URL and `COMBAT_QA_OUT` for screenshots. Requires Playwright with Edge.

## Opening sequence

Advanced → Opening configures every scene, class line, caption, control, hold,
transition and tint, and the staging around them: which painting a scene draws
on (`art`, any shipped opening painting, not only its own), whether it plays
(`enabled`), where it plays (`order`), whether it carries a title banner, plus
the wireframe, artwork scale/fit/focus, text position, alignment, size,
container (present / visible / opacity / colour) and outline. `prologueSequence`
turns order and inclusion into the playing order; the indices it returns stay
indices into the AUTHORED `config.scenes`, which is what `run.prologue.scene`
and every `gameConfig.prologue.scenes.<id>.*` key are named for, and
`prologueResumePosition` is how a run paused on a scene since switched off finds
where to carry on.

Staging is held twice, from one table: `PROLOGUE_STAGE_FIELDS` names every field
that exists both under `presentation` (the house style) and under each scene's
`stage` (its own answer, read only when the scene sets `ownStaging`), and the
rows, the defaults, the validation and `prologueStaging` all read that table, so
a field cannot be added to one home and forgotten in the other. The `night`
wash cap that used to be an `if` in the renderer is that scene's own staging.

Scenes are added into named slots, never invented at runtime: the authored
sequence carries `slots` empty scenes (`extraA`…), switched off, so every key an
added scene writes is still a key the all-or-nothing importer can refuse a bad
value for. `prologueSceneCopy`, `prologueSceneClear`, `prologueReorderChanges`
and `prologueFreeSlot` are the list editor's whole model; Settings only renders
them. `presets.<id>` are three slots a whole opening parks in
(`prologueSlotPayload` / `prologueSlotChanges` — loading is a replacement, so
the change set names the keys to unset as well). Per-scene `music`/`stinger`
reach the audio engine through the `audio` option `main.js` passes to
`mountPrologue`; the settings preview passes none and keeps what is playing.
Deliberate quiet is the `quiet` bed (`src/content/music.js`), never `stopMusic()` —
the engine remembers the context it is in.

With `captionFixedHeight` on (caption or letterbox layout), the screen sets every
scene's words at one size: the largest, never above `textScale`, at which the
longest caption in the opening fits the band, measured in a hidden copy of the
caption and again on every resize. Under 12 on-screen pixels of dialogue it stops
shrinking and the band scrolls (a phone on its side at a short band height).

The controls are the FRAME's, not the caption's: a band (`.prologue-bar`) that
is the last grid row of every wireframe, so text that floats does not take
Continue with it. `presentation.controlsPosition: 'text'` puts them back under
the words. `node tools/screenshot.mjs --only prologue` photographs the opening
(`?shot=prologue`, with `?shotSettings={…}` to stage it), which is how a staging
change is checked against the real screen rather than against its selectors. The authored
data is in `content/config/ui/screens/prologue.json`; rebuild with the config
compiler. Scene file: `prologueScenePreset` exports the opening alone in the
art-studio preset shape that `parseAdvancedConfigFile` already imports, so the
scene file and the whole-game configuration carry the same keys and one
importer reads both.
`src/model/prologue.js` projects settings without gameplay RNG. The shared
`mountPrologue` renderer serves new solo games and the settings preview.
`run.prologue` stores a version, pending/complete status and scene index; new
runs snapshot the effective overrides in the existing advanced-config snapshot.
Old saves bypass the opening. The completion callback persists before revealing
the map. `tests/prologue.test.mjs` covers configuration/preset imports, source
immutability, class lines, destination, and interrupted save recovery.
### Ratings and starting pools
Settings → Advanced → Progression controls starting stat pools, class attributes and flasks, level-up and experience. Advanced → Stats is the one home for what those points turn into: one topic per trait (Actions, Draw & hand, HP, Stamina, Mana, Poise, Ward, AR, DR, PR) holding its stat row — the same nine fields everywhere (Base, STR, DEX, CON, WIS, INT, Per level, Min, Max) — and its constants, then the resistance, impact, break, status and per-source tables. Each trait topic shows a live worked example from src/ui/models/StatsPreviewModel.js. Source models: src/model/startingStatConfig.js (the stat-row editors), src/model/statRows.js, src/model/handRules.js and src/model/combatRatings.js; grouping: src/ui/models/AdvancedSettingsGroups.js; engine integration: the meter-guard helper in src/engine/combatRatings.js (the ratings-meter rules were removed in #2633). New runs snapshot configuration; saved combat snapshots preserve both meters and fractional buildup. Validate with node --test tests/starting-stat-config.test.mjs tests/combat-ratings.test.mjs tests/hand-rules.test.mjs tests/advanced-config.test.mjs tests/advanced-settings-groups.test.mjs.

### Combat hit-stop validation

Run `node --test tests/combat-feel.test.mjs` for damage thresholds, multi-hit holds, impact haptics, skip cleanup and motion settings. Run `node tools/attic/combat-feel-probe.mjs` with an existing Playwright installation (`PLAYWRIGHT_MODULE`) for production target recoil CSS and painted frame stability at 1440x900 and 390x844. `COMBAT_FEEL_OUT` selects the screenshot directory. The browser probe uses staged production figures; physical-device and subjective visual acceptance remain separate.

### Alternative combat art

`python tools/alternative-art-build.py` exports the reviewed package identified
by `sourceCommit` in `src/ui/alternativeArtCatalog.js`. It checks source hashes,
keeps original alpha at desktop resolution, verifies decoded export alpha, and
creates smaller phone derivatives. The generated catalog has explicit canonical
actor IDs and 32 settings with independent desktop/phone layer transforms.
Runtime class/armor lookup prefers an exact appearance, then the outfit table's
explicit visual class/set alias. Shared armor retains the reviewed package's
mapping; future class-by-armor artwork can add exact IDs without replacing this
collection or changing gameplay equipment definitions.

Combat uses `combatEnvironment` / saved dungeon selection through
`combatBackdropHtml`. `fitAlternativeBackdrop` fits each art canvas to the
battlefield and its formation ground; it does not import review-page HUD or
actor positions. Companion art decorates the existing ally indicators. Named
speaker rear sprites are addressable by their canonical IDs for combat
presentation; dialogue keeps its existing portraits. These are idle images,
with no action/hand anchors, pose strips or invented animation coverage.

Check `node --test tests/alternative-art.test.mjs tests/environment-art.test.mjs
tests/alternative-formation.test.mjs`. `node tools/attic/alternative-art-qa.mjs` walks
all 32 settings at desktop and phone sizes, a mounted resize, and real
Quick start/card/end-turn interactions. Set `PLAYWRIGHT_MODULE`, `CHROME`, and
`COMBAT_ART_OUT` as needed; `COMBAT_ART_URL` plus `--play-only` checks a built
portable file. Outputs and temporary/browser storage must stay on D: locally.


## Editing enemies

Every Core enemy has a character sheet, `games/ashenspire/packs/core/characters/<enemyId>.json` (the file name is the
unique key and equals the enemy's `id`). The sheets are the source of truth for the `character.enemy` rows of
`characters.json`; do not hand-edit those rows.

Player characters have a sheet in the same folder, and `characters.json` is generated from all of them (it is
no longer merged with its old rows). A player sheet holds `stats` (attributes, attributePriority, level),
`equipment`, `relics`, `deck` (the same `{ "pool" | "card", "copies" }` entries as the row), `presentation` and `player`.
Every sheet may carry an integer `order`, its position in `characters.json`; a sheet without one follows the ordered ones, by id.

- **Stats:** `stats` (attributes, attributePriority, levelProfile, poiseMax, spFloor, mpFloor, hp). `hp` is optional: a whole number of 1 or more that replaces the attribute and level HP (row field `hpOverride`); Custom Climb `hpMult`, the floor step and `hpScaleByTier` still apply on top. `derived` is generated; edits are ignored.
- **Equipment:** `equipment` (gear by slot) and `relics`, each `{ "slot", "ref" }`.
- **Deck:** `deck` is the current deck, one reference per copy (repeat a ref for more copies). `reserve` is the cards it gains mid-fight (`enemy.unlockCards`); each reserve card must also be listed in a `behaviour.phases[].unlockCards` (and the reverse), or `--check` fails, because only a phase brings a reserve card into play. `ai` holds the planner hints per card.
- **Everything else:** `behaviour` (weaknesses, range fields, phases, firstCard, arcaneExposure, blighted, presentation). Unknown keys anywhere else (top level, `stats`) are rejected by `--check`. Unknown fields under `behaviour` pass straight through to the row, so new enemy fields (for example `element`, `startStatuses`) live there. `keyOrder` only keeps the row's key order stable; leave it.
- **References** carry a type prefix: `card:<enemyCards id>`, `gear:<gear id>`, `relic:<enemyRelics id>`, and `enemy:<id>` (reference table only). `enemies/_reference.md` and `_reference.json` (generated) list what every id means.

Shared enemy IDs, HP ranges, legacy move payloads and AI weights live in
`games/ashenspire/content/act<N>Enemies.json`. The Core sheets own Core stats, equipment, deck and adapter hints.
`games/ashenspire/packs/core/enemyCards.json` owns the referenced cards’ effects and prices.
At registry creation, the Core profile overlays the authored closing and retreat cards and their range data.
Each `ai` hint can reference a shared or declared range move with `legacyMove`.
`coreOffense: "card"` takes damage and hit count from one integer damage effect on an owned card. `coreBlock: "card"` (owner, 2026-11-20) takes the move's Block from one integer block effect on an owned card; a profile saved without it keeps the shared move's Block.
`coreSp: "card"` takes its nonnegative integer stamina cost. Either opt-in works without a closing move.
`aiWeight` is a finite nonnegative weight and `maxConsecutive` is a positive integer when supplied.
The sheet checker names invalid hint fields and the runtime adapter checks the resolved card payload.
Author card hints only under `ai`. The sheet checker refuses `behaviour.cardHints` so it cannot replace them.

After editing, run `node tools/character-sheets.mjs --write` (part of `node tools/jev.mjs regen`, which then also runs `tools/derived-tables.mjs`; run that yourself if you used --write alone); `--check` runs in `jev checks --fast`
and rejects unknown refs, duplicate ids and a stale `characters.json`. `--extract --force` rebuilds sheets from `characters.json` (use it if another tool, such as `tools/enemy-decks-convert.mjs`, rewrote the rows). Deleting a sheet and running `--write` removes that enemy.
