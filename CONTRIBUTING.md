# Contributing to AshenSpire

## Ground rules

1. **[SPEC.md](SPEC.md) is the source of truth.** Formulas, orderings, and state shapes marked contractual there don't change in a feature PR — change the spec first, in its own PR, then implement.
2. **No FromSoftware assets or proper nouns.** Every new asset gets a line in [CREDITS.md](CREDITS.md) with source URL + license (CC0 / CC-BY / OFL only), and enters through its established path. Since docs/EXTERNAL-ASSETS-PLAN.md step 13 every asset file — the art (`assets/…` ids, both tiers), sound effects (`assets/sfx/<id>.ogg`), the score's renders (`music/…`, loaded through `music/manifest.json`), the map tiles and the fonts (`assets/fonts/`, referenced from `styles/kit.css`) — enters through a PR to the `ashenspire` branch of [`cehinds/AI-Art`](https://github.com/cehinds/AI-Art/tree/ashenspire) and its `ashenspire-hd-assets-v<N>` release, then a PR here that bumps `art-release.json` and rewrites `art-manifest.json` (`node tools/art-manifest.mjs --write`). Game code names an asset by its id and resolves it through `assetUrl()` (`src/ui/assetmap.js`), or `SFX_MANIFEST` in `src/content/sfx.js` for a sound. The score's source, `music/score/*.mjs`, stays here.

   **The automated path** (`.github/workflows/art-migrate.yml`, owner, 2026-10-11). A pull request into `dev` that adds or modifies art (the high tier under `assets/`, light images under `assets-mobile/`, display images under `assets-display/`, fonts, score renders `music/…`, `map-detail/` and `art/`; display JSON/Markdown catalogs and score source stay here; owner 2026-10-25 supersedes the earlier light-tree exception) is moved by its **intake** job: `tools/art-intake.mjs` stages those files in an intake branch of `cehinds/AI-Art` and opens a pull request into `ashenspire`, and this pull request's check stays red until the art has left it. When that art pull request merges, the art repository's release publishes `ashenspire-hd-assets-v<N>`, and the **pin-bump** job (every six hours) opens the `art-release.json` bump into `dev`. The pin-bump pull request is pushed and opened with `ART_REPO_WRITE_TOKEN` too (owner, 2026-10-11), so CI runs on it; without the secret it falls back to `GITHUB_TOKEN` and CI does not run. The intake runs on `pull_request_target`, not `pull_request`: the workflow definition that holds the token is the base's, so a pull request cannot edit it to reach the token, and a fork's run names no secret. The manual path above remains the fallback, for a pull request from a fork or a repository without the `ART_REPO_WRITE_TOKEN` secret.
   Display-image exports keep their `assets-display/...` runtime IDs and ship from `AI-Art/common/assets-display/`; the eight game-owned display JSON/Markdown catalogs stay here. Advance the published release pin and its matching canonical manifest atomically. Use [the Visual Studio and art authoring guide](docs/ART-AUTHORING.md) for separate game/art checkouts and explicit preview/export commands.

   The shared host keeps each project separate: intake and discovery use only `ashenspire`, and pin discovery accepts only `ashenspire-hd-assets-v<N>`. The archive names stay `hd-assets-v<N>.zip`, `light-assets-v<N>.zip` and `common-assets-v<N>.zip`. Existing pins to [the original AshenSpire-art repository](https://github.com/cehinds/AshenSpire-art) remain readable; original source and license records are preserved.

3. **Engine stays headless.** Nothing under `src/engine/` may reference `document`, `window`, `localStorage`, or timers. If a change can't be tested headlessly (`node tests/run-node.mjs`, or `tests/index.html` in a browser), it doesn't belong in the engine.
4. **Content is data.** A new card, relic, **status**, enemy, or event is a data object in one `src/content/` file, validated against its schema (spec §3.14). If you find yourself writing imperative per-entity code, extend the effect/formula/trigger DSL instead (spec §3.4–3.7) — or, as a last resort, use the budgeted `scripts.js` escape hatch (<5% of content, justified in a comment).
5. **Tests green before merge.** `node tests/run-node.mjs` exits 0 (DEVELOPER.md, *Run & test*; `tests/index.html` runs the engine suite in a browser). New mechanics ship with new assertions.
6. **Code follows [CODE-STYLE.md](CODE-STYLE.md).** Rules, numbers and player text live in config, not code; Allman braces, vertical lists, split ternaries, no repeats, and comments of 2 lines at most, in every file a change touches.

## Coordination and release boundary

How work is branched, reviewed, and merged is the [Branch model](#branch-model)
below.
A session merges its own PRs into `dev` once they are mergeable and
green (rule 6 below, standing approval, owner, 2026-10-13), then
promotes `dev` to `review` (the pinned "Dev code review" session then carries `review` to `test`); only the owner merges to `release` or `main`,
creates a release tag, or publishes a release.

## Branch model

```
worker/<topic>/<task> (local) ──► worker/<topic>/<task> (origin) ──► feature/* ──► dev ──► review ──► test ──► release ──► main
                      (smoke on PR→dev, code review at review, heavy suites at test, polish + Windows installer at release)
```

| Branch | Rules |
|---|---|
| `worker/<parent-topic>/<task>` | One worker's task, cut from its parent branch (`worker/CdCiPipelines/branch-cleanup` for `chore/CdCiPipelines`) and pushed to origin. Only the orchestrator merges it into the parent. The local copy and worktree are removed once the parent merges into `dev`. The origin copy is deleted by `worker-branch-cleanup.yml` on a push to `test` (unchanged: it runs when `review` is promoted to `test`). |
| `main` | Always playable. Merge-only from `release`. Tag releases here (`v0.1.0` = M1, `v0.2.0` = M2, …). |
| `release` | Staging. Promoted from `test` (owner only), through an `rc/<version>` branch pinned at the tested RC SHA (docs/RELEASE-CHECKLIST.md), when a milestone's acceptance criteria (spec §9) are met; only fixes land here before merging to `main`. |
| `dev` | Default integration branch. All feature PRs target `dev`. A `feature/*`, `chore/*` or `fix/*` PR merges once its conflicts are resolved and fast checks are green; the session merges it itself (rule 6, standing approval, owner, 2026-10-13). Code review happens on `review`, not per PR (owner, 2026-12-06). |
| `alternative/dev`, `alternative/test` | Frozen historical branches (owner, 2026-10-09). Their approved combat perspective is now the default on regular `dev` and `test`. Bring all new work to `dev`; do not push, merge, sync or dispatch branch-writing jobs to either retired branch. Existing named variants retain their separate rules below. |
| `review` | Long-lived branch between `dev` and `test` (owner, 2026-11-07). Owned by the pinned "Dev code review" Claude Code session, which is read-only on code: it reviews what each `dev` → `review` promotion brought in and, when clean, promotes `review` → `test` with a PR it merges (merge commit). Sessions that merge a PR into `dev` promote `dev` → `review` (rule 6). Nothing is fixed on `review`: a finding is fixed by a `chore/*` branch cut from `dev`, a PR into `dev`, a new promotion to `review`, review, then on to `test`. On `review`, `tests.yml` runs the core suite and the discovered shards (owner, 2026-11-27); the heavy CI stays on `test`. If the merge auto-deletes `review`, `restore-test-branch.yml` recreates it at `test`'s tip (which contains it after a review → test merge). |
| `test` | Where the heavy CI runs: every push to `test` runs the long suites, and raises the build ordinal (the fourth number) by one (`version-advance.yml`). Only `review` promotions land here (a `review` → `test` PR the review session merges, rule 6), and `release` is promoted from `test` (owner only, through a pinned `rc/<version>` branch). If `test` is ever deleted, `restore-test-branch.yml` recreates it from `release`, so a fix that landed only on `release` must be merged back into `dev` (a `release` → `dev` PR) before the next promotion; then every heavy run tests what `review` holds; balance experiments go on their own `experiment/<topic>` branch cut from `dev` (cherry-pick winners back), never on `test`. Force-pushes allowed only on a `feature/*` branch only you have pushed to (a rebase onto `dev`); nowhere else. |
| `feature/<topic>` | One unit of work, branched from `dev`. Prefix milestone work with it, e.g. `feature/m1-combat-slice`, `feature/m2-map-gen`. `fix/*` and `chore/*` branches follow the same rules. After a successful feature build, CI publishes the current branch at `https://cehinds.github.io/AshenSpire/branches/<branch>/latest/` as a sandboxed preview: it runs in an iframe without same-origin access, and progress is not kept. The build is served as text, never as a page on the site. It is refreshed after successful code builds; stale previews are omitted. No open PR is required. |

## Commits & PRs

- Small, focused commits; imperative subject line ≤ 72 chars (`Add Bleed burst threshold scaling`), body explains *why* when it isn't obvious.
- PRs into `dev` include: what changed, how it was verified (which tests / manual steps), and a screenshot or GIF for UI changes.
- UI changes also include the [component catalog](docs/component-catalog.html) in the PR/merge summary. Update the catalog and its visual miniature when a component ID, model, renderer, composition, or reuse surface changes.
- Balance number changes cite the reasoning. There is no win-rate target (owner rulings D1 and D16 in docs/FINISH.md), and every balance number stays configurable.

### Feature branch previews

Every feature change must have a working test-build link and screenshots near
the top of the feature branch's root README, directly after `# AshenSpire`.
Keep this feature-specific evidence inside one removable block:

```markdown
<!-- feature-preview:start -->
## Feature preview — <feature name>

[Play this feature build](<verified GitHub Pages build URL>)

<Brief description connecting the change to the build and captures.>

| Mobile | Desktop | Wide | Tablet |
| --- | --- | --- | --- |
| ![Mobile: describe change](docs/preview/features/<feature>/mobile.png) | ![Desktop: describe change](docs/preview/features/<feature>/desktop.png) | ![Wide: describe change](docs/preview/features/<feature>/wide.png) | ![Tablet: describe change](docs/preview/features/<feature>/tablet.png) |
<!-- feature-preview:end -->
```

Code pushes to feature/fix/chore branches (case-insensitive) run
`.github/workflows/feature-preview.yml`, building the exact branch commit.
After a successful build, GitHub Pages publishes a browser-playable preview at
`https://cehinds.github.io/AshenSpire/branches/<branch>/latest/` using the exact
branch spelling. An open PR is not required. Put this verified **Play** link
first in the feature README; keep the successful run's artifact as an optional
download backup. Verify the deployed game loads the change before presenting
the link as working.

Pages serves feature builds inside a sandboxed frame; browser progress is not
persistent. A successful build remains eligible after README, CONTRIBUTING or
docs-only changes. Code changes require a fresh successful build; stale builds
are removed on the next publication. Artifacts expire after 14 days, so renew
an expired preview with a manual feature workflow dispatch. GitHub sign-in is
required only for artifact downloads, not for playing the Pages preview.

Capture and inspect real mobile, desktop, wide and tablet views of the change.
Track their files in `docs/preview/features/<feature>/`. Include a capture record
there naming the feature, source commit, full build version/digest, capture
date, viewport sizes and playable URL so the images are associated with the
change. Explicitly stage only intended files with `git add -f -- <paths>`.
The existing release screenshot gallery remains separate and must still be
verified under [README screenshots](#readme-screenshots).

Run `node tools/feature-preview.mjs --check` to validate marker pairing and
placement; manually verify the link, four captures and capture record.
**Before merging into `dev`, remove the feature block and its feature artifact
folder.** Run `node tools/feature-preview.mjs --remove`, then remove only
`docs/preview/features/<feature>/` for the completed feature. The helper refuses
malformed or duplicate markers and strips only the marked block; release
screenshots, AI disclosures and `readme-sync` blocks must remain intact. Keep
this shared protocol, helper and feature-preview workflow after promotion. This is mandatory merge
cleanup, even when the feature's preview is useful during review.

### README screenshots

Keep the README concise: play/download table, release screenshots, feature
checkboxes, essential guides and a prominent AI acknowledgement. Detailed setup,
authoring and QA links belong in `docs/PROJECT-GUIDE.md`.

Every listed playable channel, including primary Dev/Test/Release/Main and all
alternatives, carries its published build badge beside its play/download links.
Use that channel's `latest/build.svg`, linked to its history. Verify every listed
badge and play/download target whenever the README changes. Installer build
records identify installer payloads separately from hosted game builds; a build
chooser must name the selected game version. Pinned examples name the full version.

Check only implemented features; release acceptance stays open until its own
evidence is complete. Describe AI authorship of original project work alongside
third-party fonts/software and unresolved provenance. Never infer an asset licence.

Whenever the root README is updated, verify its screenshot gallery against the
latest published build in the [Release history](https://cehinds.github.io/AshenSpire/release/).
If that release changed, replace the gallery with real captures from that
published build in the same PR. If it has not changed, verify that the existing
gallery still identifies that build; identical images do not need recapturing.

- Embed representative gameplay images with short captions and useful alt text:
  character creation, exploration, card combat, and a shop or progression screen.
  Include a phone view when the released game supports that layout.
- Identify the channel, full version, source commit, capture date, viewport, and
  pinned playable URL in the gallery's capture record. Keep each release's images
  in `docs/preview/releases/<full-version>/` and update the README image paths.
  New files under "docs/preview/" are ignored by default; explicitly stage only
  the intended gallery files with "git add -f -- <paths>".
- Wait for the actual screen and its artwork to finish loading. Inspect every
  image for readability, missing artwork, cropped controls, and loading screens
  before committing it. Use the game's existing screenshot states where useful
  and record them; do not present posed captures as completed playthroughs.
- Use the Release channel's published version, not a newer Dev/Test snapshot or
  an installer's publication timestamp. Label release candidates accurately and
  keep alternative previews and older QA evidence clearly identified.
- In the PR verification notes, name the release checked and whether the gallery
  was refreshed or verified unchanged. Screenshot maintenance does not authorize
  advancing `release` or `main` or publishing a release.

### A pull request is not done until it is merged and promoted

Owner's rule, 2026-09-18 (merging handed to sessions 2026-09-26; standing merge
approval 2026-10-13, replacing the 2026-10-11 per-PR owner review), for every
session and agent working here. The session that opens a PR takes it all the
way: through review, into `dev`, then promoted to `review` (rule 6; the review session carries it on to `test`). The owner merges only to
`release` and `main`.

1. **Open it ready for review, never as a draft.** Say in the body what is
   unverified rather than hiding it behind draft status.
2. **Review happens on `review`, not per pull request** (owner, 2026-12-06).
   A PR into `dev` needs no review by another agent or session before it
   merges. The pinned "Dev code review" session reviews what each `dev` →
   `review` promotion brought in. A session may still ask `ashen-reviewer`
   for a second look at a risky diff; then verify each finding against the
   diff, fix what stands, and note the outcome in the PR.
3. **Keep it mergeable.** Whenever anything else lands on the base branch,
   merge the base into your branch (or rebase, on a branch only you have
   pushed to), resolve every conflict yourself, and regenerate the derived
   files with the tooling, never by hand, in the order the CHANGELOG.md
   header gives. The *receipt* is the PR's own fragment,
   `changelog.d/<N>.md`: one receipt line linking the PR, with no stamp
   ([changelog.d/README.md](changelog.d/README.md)). The *box* is
   `buildordinal.json`, which the build writes. Do not edit `CHANGELOG.md`,
   `src/content/changelog.generated.js` or commit `buildordinal.json`: every
   merge moves them, so an open PR that touches them conflicts each time a
   neighbour lands. After your merge, the build-stamp workflow folds your
   fragment into `CHANGELOG.md`, stamps it with the build it shipped in,
   deletes the fragment and pushes that to `dev`. `receipts.yml` fails a PR
   with no fragment, or with its receipt written into `CHANGELOG.md`. Commit
   the source and the fragment, **never the built HTML**:
   it is ignored on `dev`, and CI builds it and publishes it as the
   `dev-standalone-<commit>` workflow artifact. The owner never resolves a
   conflict.

   A PR with a fragment does not conflict when the stamp moves `dev`, so no
   bot re-stamps it. The `pr-restamp.yml` bot is retired: its `GITHUB_TOKEN`
   pushes started no checks on the PR. An older PR whose receipt is still in
   CHANGELOG.md moves it into `changelog.d/<N>.md` when it next merges `dev`.
4. **Keep it green.** A failing test or gate is yours to root-cause and fix;
   "flake" is not a diagnosis. Never skip or quarantine a test to get green.
   The one way to switch a test off is `tests/registry.json`, with its reason;
   old tests that pin retuned numbers are switched off there until a
   data-driven test replaces them (owner, 2026-11-28; docs/DATA-DRIVEN-TESTS.md).
   Stages (owner, 2026-10-11; DEVELOPER.md, *Which checks gate a pull request*
   lists each check):
   - **PR into `dev` and push to `dev`: smoke, about five minutes or less.**
     `tests.yml`'s ten critical dev cases (the check is still named `core suite`), `receipts.yml`,
     `dev-preview.yml`'s preview build and fast gates, `quick-start.yml`, and
     `art-migrate.yml`'s intake. A PR is gated by these alone.
   - **Push to `review`: the discovered test shards** (`tests.yml`, `--no-slow`),
     moved off `dev` (owner, 2026-11-27). A red here is fixed on a `chore/*` PR into `dev`.
   - **Push to `test`: the heavy functional suites.** `ci.yml`'s test-stage
     jobs (3-OS tests, all discovered shards, tool self-tests, the bundler parse
     gate, the real-browser checks), `dev-preview.yml`'s reachability gates,
     `map-camera.yml`, `tutorial-reach.yml`.
   - **Push to `release`: polish.** `ci.yml`'s polish jobs (the reproducible
     build, Fullscreen first, the build stamp and cold boot, layout, hint strip
     and motion), and `windows-installer.yml`. `release` receives only the
     SHA already tested at `test`, so the functional suites are not re-run, unless its tree differs from `test` (a fix landed on `release` directly), in which case `ci.yml`'s `stage` job runs them too.
   To read a heavy suite on your PR before promotion, dispatch that workflow on
   your branch by hand; a red at `test` or `release` is yours to fix like any
   other.
5. **Keep checking after you open it.** Until it is merged or closed, re-check
   it after every merge to the base branch and on a check-in you schedule
   yourself (an hour apart is enough);
   if two open PRs touch the same code, message the other session and agree
   who lands first and who rebases.
6. **Merge into `dev` yourself, then promote to `review`** (owner, 2026-09-26;
   standing merge approval 2026-10-13; `review` stage added 2026-11-07, before
   that the promotion went straight to `test`). The long suites run at `test`,
   which only the "Dev code review" session promotes to (from `review`).
   - **Standing merge approval.** The owner no longer approves each PR; this
     replaced the 2026-10-11 per-PR review gate. A `feature/*`, `chore/*` or
     `fix/*` PR, in any letter case (`Feature/`, `Chore/`, `FIX/` …), merges
     into `dev` once rules 1–4 hold (conflicts resolved, fast checks green;
     review happens on `review`, owner, 2026-12-06). Send the owner the PR
     link, the preview link and fresh screenshots of anything visible, but do
     not stop and wait. `main` stays owner-only.
   - Once rules 1–4 hold, merge the PR into `dev` yourself. Use a merge
     commit.
   - **Or label it `merge-on-green` and let the merge bot merge it.** Sessions
     may not poll CI, so once the PR is ready (conflicts resolved, receipt
     written), add the label. `merge-on-green.yml` merges it with a merge
     commit pinned to the head it judged, as soon as that head's fast checks
     (`core suite`, `receipts`, `preview`, `stage decision`, `quick start input
     count (real browser)`) have all passed. A failed check leaves it open for
     you to fix; a conflict gets one comment per head commit. It merges with
     `GITHUB_TOKEN` (no secret to create). A merge made with that token starts
     no push workflows, so the bot then dispatches each workflow that runs on a
     push to `dev` (build-stamp, architecture-sync and the rest). GitHub does not
     let that token merge a change under `.github/workflows/`, so such a PR gets
     one comment and you merge it yourself. The lists live in
     `.github/merge-on-green.json`. The bot does not promote: the session, or
     the main session, still promotes `dev` → `review` as below.
   - Wait for `architecture-sync` to settle: every push to `dev` starts a
     run that commits a refreshed `docs/ARCHITECTURE-CURRENT-DEV.md` back to
     `dev`, and a newer push cancels the older run. Promote only when the
     latest run on `dev` has succeeded and `dev`'s tip is the commit it
     covered or its own bot commit.
   - Wait for `build-stamp` on the same tip, too. Every push to `dev` starts a
     `build-stamp` run that rebuilds `dev`, re-points the landed receipts and
     commits the box as `build: stamp <release>.<ordinal> [build-stamp]`. Promote
     only when that run has succeeded and `dev`'s tip is that stamp commit, or a
     later docs-only bot commit. Its dispatched `dev-preview` run on the stamped tip
     must also have succeeded, since that artifact is the playable build for it.
     Then open a PR from `dev` into `review` and merge it yourself, with a
     merge commit. Immediately before merging this `dev` → `review` PR,
     check again: its head must still be the `dev` tip, that tip's latest
     `architecture-sync` and `build-stamp` runs must have succeeded, and its
     dispatched `dev-preview` must have succeeded. If `dev` moved, wait for
     its syncs to settle and check again. If a promotion PR is already open,
     use that one rather than opening another.
     The pinned "Dev code review" session reviews the promoted `review` tip
     and, when clean, merges a `review` → `test` PR with a merge commit.
     This PR must carry the reviewed `review` tip; it need not equal `dev`.
     A push to `test` runs the full 3-OS matrix, so when several of your PRs
     land together, promote once after the last.
   - A promotion does not advance the release candidate (the third
     component of `contentBundle.version`); a push to `test` raises only the
     build ordinal (the fourth number) by one. A push to `release` (the cut)
     advances the candidate, and a push to `main` advances MINOR, both
     automatically through `version-advance.yml`; do not open a bump PR or
     hand-edit the triple ([docs/versioning.md](docs/versioning.md)).
   - Every push to `test` (a `review` → `test` promotion) also starts `sync-test-to-alternatives.yml`.
     Existing named pairs such as `alternative/art/dev` → `alternative/art/test` receive
     the promoted snapshot, then the alternative dev result is merged into its
     test branch. No missing branch is created. Both updates are pushed
     atomically, without force. Alternative-specific source paths, including
     deletions, are protected: overlapping upstream edits stop the whole sync
     for review, even if Git could merge them. Only the generated build ordinal
     and architecture snapshot are regenerated. Reconcile a blocked sync while
     preserving the variant, then rerun it from `dev` or `test`.
     The exact root pair `alternative/dev` → `alternative/test` is excluded;
     both refs are frozen under the owner's October 9 decision. Never restore
     the retired root sync workflow or bypass its branch-update restriction.
   - Alternative dev/test use the same stage-specific checks and build tiers as
     primary dev/test. The sync explicitly dispatches those workflows because
     bot pushes do not trigger them. Check the sync and alternative runs as well
     as primary test; a blocked sync or red alternative check is not a completed
     promotion. Alternative previews have their own Pages section and README
     build badges; successful preview runs refresh Pages through the default
     branch, without changing the Pages environment's allowed branches.
   - Watch the `test` run if you are the review session; otherwise the review
     session owns it. A red there, or a finding in review, is fixed with a new
     `chore/*` PR cut from `dev` into `dev`, which is then promoted to `review`
     again. Never fix on `review` or `test` directly.
   - Never merge to `release` or `main` (see
     [Coordination and release boundary](#coordination-and-release-boundary)).
     A push to `release` publishes the Pages site on its own (owner, 2026-10-11),
     once the `github-pages` environment admits `release`; `main` still publishes
     only on the owner's dispatch.

### Builds are built by CI, not committed

Owner's rule, 2026-09-26. The built HTML (the root `AshenSpire.html`, and
every HTML under `build/` and `dist/`, with the `packs/` and `objects/` the
pack-shaped build writes beside it; docs/EXTERNAL-ASSETS-PLAN.md step 8e) is
never committed: a pull request carries source, its receipt fragment
`changelog.d/<N>.md`, and regenerated source modules when their authoritative data changes. Built
HTML remains ignored. CI builds every pull request into `dev` and every
push to `dev`, `test`, `release` and `main`, runs the gates that read a build,
and uploads the result as the `<branch>-standalone-<commit>` workflow
artifact; a push to `test` is the playtest build. Where the ordinal comes
from, what each branch keeps and how Pages gets its builds are in
[docs/versioning.md](docs/versioning.md#builds-are-not-committed-2026-09-26).

### Sandbox QA before the PR

Owner's request, 2026-11-07: test a visible or behavioural change in a real browser against the request before the PR, with a list of what failure and success look like. Write acceptance criteria, run `node tools/qa-sandbox.mjs <acceptance.json> --base origin/dev` (`npm run qa:sandbox`), and paste the *Acceptance criteria* block (it is in `.github/pull_request_template.md`) into the PR body. How, and a worked example, are in [docs/qa/SANDBOX-QA.md](docs/qa/SANDBOX-QA.md).

### QA evidence goes to CI artifacts, not the tree

Owner's ruling, 2026-10-10. Bulk machine-generated evidence — full browser-run
`results.json` / `*-results.json`, `*-geometry.json` dumps, `browser-health.json`
and similar raw output — is uploaded with `actions/upload-artifact` by the
workflow that produces it, or kept outside the repository for a local run, and
is never committed (#1781 added ~1.1M lines of it; history is not being
rewritten). `docs/qa/` is no longer kept in the tree (owner, 2026-10-11): it is
ignored, and the local QA tools write to the ignored `scratch/qa/`. Evidence a
document needs to show goes under one of the folders below, and
`tests/qa-evidence-size.test.mjs` (a discovered test, so it gates a PR into
`dev`) fails any tracked JSON over 256 KiB under `docs/qa/`,
`docs/art-evidence/`, `docs/preview/`, a `receipts/` or
`evidence/` folder, or anywhere under `tools/`, and any tracked image
(png, jpg, jpeg, webp, gif) over 256 KiB under `tools/`, unless its `ALLOWED`
list names the file and the tool or test that reads it. `tools/results/` is
ignored (H5, 2026-11-07): local runs write to `scratch/qa/<tool>/`, and a
workflow that produces screenshots uploads them with `actions/upload-artifact`.
Images under the `docs/` evidence folders are not gated yet; oversized ones are
still tracked there and need their own cleanup. The oversized #1781 files were removed from the tree on
2026-10-10; `git log --diff-filter=D -- <path>` finds the removing commit and
`git show <commit>^:<path>` restores the bytes.

## Adding content (quick reference)

Full walkthroughs live in [DEVELOPER.md](DEVELOPER.md); a plain "to change X, edit Y" table is in [docs/MANUAL-EDITING.md](docs/MANUAL-EDITING.md). Short version:

- **Card:** add a row to `games/ashenspire/content/cards/<class>Cards.json` (`heraldCards`, `reaverCards`, `starseerCards`, `armamentCards`, `colorlessCards`, `corruptedCards`) — id, name, cost, type, rarity, effect opcodes, text template, upgrade override — then `node tools/content-build.mjs` (launch does it). `src/content/cards/<class>.js` is a re-export, not a place to author; `rogue.js` holds builder functions and stays JS.
- **Relic:** add a row to `games/ashenspire/content/relics.json` — id, rarity, passives, text template — then `node tools/content-build.mjs` (launch does it). Its combat trigger is a property rule sharing the id (a `nodes.csv` row + `nodeEffects.json` + a `tagging.csv` line; DEVELOPER.md "Add a relic"). `src/content/relics.js` is a re-export, not a place to author. Flasks and stances: `flasks.json`, `stances.json` the same way.
- **Status:** add a row to `games/ashenspire/content/statuses.json` — stack mode, decay, optional meter/modifiers/hooks — then `node tools/content-build.mjs` (launch does it). No engine code. `src/content/statuses.js` only joins the compiled rows with the expansion rows.
- **Enemy:** add a row to `games/ashenspire/content/act<N>Enemies.json` — hp range, poiseMax, weighted move table with `maxConsecutive` — then `node tools/content-build.mjs` (launch does it). `src/content/enemies/act<N>.js` is a re-export, not a place to author.
- **Core enemy (pack):** edit its character sheet `games/ashenspire/packs/core/characters/<id>.json` (stats, equipment, deck, reserve) and run `node tools/character-sheets.mjs --write`; the sheets own the enemy rows of `characters.json` (DEVELOPER.md, *Editing enemies*).
- **Class:** edit its row in `games/ashenspire/content/classes.json` (stats, starting kit, `cardPool`), then `node tools/content-build.mjs`. `src/content/classes.js` is a re-export and keeps only `LOCKED_CLASSES`.
- **Event:** add to `games/ashenspire/content/events.json` — text + choices, each choice a list of run-level effects — and its choice ids to `games/ashenspire/content/eventChoiceIds.json` (same length as `choices`), then `node tools/content-build.mjs` (launch does it). Quest chains and history gates: `questChains.json`, `eventSpeakers.json`, `eventHistoryRequirements.json`, `eventChoiceHistoryRequirements.json` (DEVELOPER.md "Add an event"). `src/content/events.js` is a shim, not a place to author.

Then add the id to the relevant reward/encounter pool and, for anything with new mechanics, an assertion in `tests/engine.test.js`.

