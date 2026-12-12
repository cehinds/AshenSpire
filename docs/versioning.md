# Versioning — when each segment increments

The in-game stamp is `BUILD <MAJOR>.<MINOR>.<CANDIDATE>.<BUILD> · src <digest>`
(the current triple is `contentBundle.version` in `src/content/index.js`;
see "The candidate is the third component" below). This document is the
decision workflow for the three authored segments. It changes no machinery:
the one home for the string is `src/buildversion.js`, the release triple
lives only in `src/content/index.js` (`contentBundle.version`), and
`node tools/buildversion.mjs --check` keeps anyone from re-typing either.

## The four segments and their owners

| Segment | Who moves it | How |
|---|---|---|
| MAJOR | Constantine (Tier 2 decision) | hand-edit the one home, via PR |
| MINOR | nobody — `version-advance.yml` | advanced automatically by version-advance.yml on a push to `main` (`release` → `main`); candidate resets to 0 |
| CANDIDATE (third component) | nobody — `version-advance.yml` | advanced automatically by version-advance.yml on a push to `release` (the `test` → `release` cut) |
| ordinal | nobody — `tools/bundle.mjs` writes `buildordinal.json` | derived, every rebuild |
| digest | nobody — derived from the covered source set | derived, every rebuild |

The ordinal ORDERS builds and the digest IDENTIFIES the source; neither ever
carries meaning about the size or importance of a change. A huge change and a
typo fix both move the ordinal by the same amount, on purpose — magnitude is
the release triple's job, and only a decision moves the release triple.

## Decision workflow at PR time

Ask these in order; the first "yes" names the bump. Record the answer as one
line in the PR body ("Version: no bump" / "Version: 0.7.2 after the 0.7.1.1848 cut").

```text
1. Does this PR break existing saves with no migration path,
   or is it the first governed public release?          → MAJOR
2. Has `release` merged to `main` since the last bump?   → MINOR (candidate resets to 0)
3. Has `test` been cut to `release` since the last bump? → CANDIDATE (tail resets to 0)
4. Anything else — refactors, docs, evidence, tooling,
   tests, dormant candidates, behavior-preserving ports  → NO BUMP
   (the ordinal and digest still move on rebuild; the
   CHANGELOG receipt still records the delivery)
```

Rules 2 and 3 move MINOR and the candidate by branch events, not by PR content
(owner, 2026-10-30), and since 2026-11-01 `version-advance.yml` makes the move,
not a PR; see the two bullets under *Release candidates*. A PR never hand-bumps.

Rule 4 is why #508 (the whole framework candidate) and #509 (the first port
tranche) did not move `0.4.0`: both are proven behavior-preserving, so the
player's game did not change. The stamp is a promise to the player, not a
diffstat. The framework's own milestones map ahead of time:

- each behavior-preserving port tranche → **no bump**
- the atomic cutover (registries become sole authority, gate SUCCESS) → **0.5.0**
- Weight Class / Stamina / Dodge Roll turning ON for players → **0.6.0** (or
  rides 0.5.0 if cutover and enablement ship together)
- first governed release (release status leaves RED) → **1.0.0**

## Release candidates — the stamp names the milestone in flight

The ladder above answers "did the player's game change?" and it is why
nine behavior-preserving framework tranches left `0.4.0` alone. It could not
answer the other question the stamp gets asked: "which release is this build
a candidate FOR?" A QA tester holding `0.4.0.1903` had no way to read that
the framework port was in it, and the owner rightly asked why a change that
size was invisible in the number.

The answer is semver's own pre-release segment, not a bent ladder:

- **`<next>.<minor>.<patch>-rc.<n>`** stamps a line that is a CANDIDATE for
  the next release triple. `0.5.0-rc.1` says "the next release is 0.5.0 and
  this is its first candidate"; it orders BELOW `0.5.0`, so the final stamp
  still marks the milestone (the cutover gate SUCCESS) and nothing is
  claimed early.
- **`rc.<n>` advances when the owner names a new candidate for QA** (historical; since 2026-11-01 version-advance.yml advances the candidate on each release cut) — every
  candidate QA receives is distinguishable by its stamp, and the ordinal keeps
  ordering builds within it. It once advanced at every `dev → test` promotion;
  since 2026-09-26 every session promotes `dev` after each merge
  (CONTRIBUTING.md rule 6; to `review` since 2026-11-07), so a promotion alone no longer
  advances the candidate. A push to `test` (the `review` → `test` promotion) raises only
  the ordinal.
- **Ordering is by the WHOLE version, component-wise numeric** — superseded
  2026-09-01, see "The candidate is the third component" below. Until then the
  ordinal was the one monotonic key: it never reset, so any two builds sorted
  by it alone, and every tool that orders builds (`about-changelog`,
  `buildversion` row H) read the ordinal column.
- **The `-rc` suffix is dropped by the owner's release cut** (`rc/<version>` → `release`, a branch pinned at the tested RC SHA on `test`,
  owner-exclusive). The cut advances the CANDIDATE (third component) for the
  line that follows (see "A release cut advances the candidate" below); MINOR
  moves when `release` merges to `main`. Nothing else removes it.
- **A main merge advances the minor (owner, 2026-10-30; automatic since 2026-11-01).** When `release` is
  merged to `main`, `.github/workflows/version-advance.yml` commits to `dev`
  that moves the MINOR (second
  component) in `contentBundle.version` by one and resets the candidate to `0`,
  so the next build reads `<major>.<minor+1>.0.0`. Example: after 0.7.x reaches
  `main`, the next build is 0.8.0.0. MAJOR stays the owner's Tier 2 decision.
- **A release cut advances the candidate (owner, 2026-10-30; automatic since 2026-11-01).** When `test` is
  cut to `release`, `.github/workflows/version-advance.yml` commits to `dev`
  that moves the candidate (third
  component) in `contentBundle.version` by one, so the next build after the
  release reads `<major>.<minor>.<candidate+1>.0`; `bumpOrdinal` restarts the
  tail on its own. Example: 0.7.1.1848 was released on 2026-10-25 (PR #2316,
  https://github.com/cehinds/AshenSpire/pull/2316), so the first build after it
  is 0.7.2.0. Two releases must never share a triple (0.7.1.1784
  and 0.7.1.1848 both carried 0.7.1, which prompted the rule).
- The triple in the pre-release (`0.5.0` here) is the ladder's answer for the
  milestone in flight; it moves only when that answer changes.
- **The candidate rides in the third component, and `0.5.2-rc.1` is refused.** Not a
  narrow regex — a slot that does not exist. The stamp holds major, minor,
  candidate and build; a candidate that also carried a base patch would be a
  fifth fact with nowhere to go, so `0.5.2-rc.4` and `0.5.1-rc.4` would BOTH fold to `0.5.4` and two
  different releases-in-flight would share one version. Review on #579 built
  `0.5.2-rc.4.9 → 0.5.1-rc.4.10`: a rise by the folded version while the
  release the candidate is *for* moved backward. It is the same collision the
  `rc`-only rule refuses in the tag, through the other component, and the same
  answer — the NOTATION would have to change before such a release could be
  stamped, so until then it is refused rather than silently folded.

## The candidate is the third component (2026-09-01)

Constantine, reading `0.5.0-rc.4.1959`: "I must have misunderstood the ordinal
... I thought it was going to be something like 0.5.3.2" — and then the rule,
the tail "should restart the ordinal to 0.5.4.0 and increment from there".

So the stamp is `<MAJOR>.<MINOR>.<CANDIDATE>.<BUILD>`. The candidate number
moves into the third component and the tail counts builds WITHIN that
candidate, restarting at `0` when the candidate advances. `0.5.3.1` is the
second build of the third 0.5 candidate. The triple's one home is still
`contentBundle.version` in `src/content/index.js`. When this was written it
read `0.5.4`, the same fact in his notation; that file holds today's value. So
the one home and the one composition are unchanged; only what the components
MEAN moved.

What this changes, each with the check that carries it:

- **The ordinal no longer orders on its own, and nothing may read it as if it
  did.** `0.5.4.0` is newer than `0.5.3.2` with the lower tail. Comparison is
  component-wise numeric over the whole version, and `about-changelog` compares
  stamp tuples on that basis.

  **`bumpOrdinal`'s reset and row H's comparison are two different rules, and
  conflating them is a defect this document once carried.** The BUILD resets
  the tail to `0` when the release string moves — that is where `0` comes from,
  and it is the only place it is required. Row H asks a weaker and different
  question: did the WHOLE VERSION rise? Within one release that reduces to a
  strictly higher tail. Across a release change it does not, and must not: a
  candidate branch that produced several builds before merging lands on a
  non-zero tail, and `0.5.4.9 → 0.5.5.3` is a perfectly ordered advance. Row H
  demanding `0` there was the defect #574 shipped and #579 removed; stating the
  rule as a reset would invite its restoration. A parent whose era cannot be
  established — an ordinal recorded with no release beside it — is UNKNOWN,
  which blocks, because a missing field is not proof that the parent predates
  the field.

  **Only a version the grammar admits is ordered at all, and the grammar has
  ONE home.** The tuple builder asks `releaseSyntaxError` rather than restating
  part of the syntax, so an arity the grammar forbids is refused with the
  non-numeric components it always refused. It restated the shape once, and a
  parent recording `0.5` was ranked as `[0, 5, <ordinal>]` against a `0.5.5`
  child — the parent's TAIL compared against the child's CANDIDATE, reported as
  a rise. Row F sees only the CURRENT record, so an unorderable parent is
  visible to row H alone; there it is UNKNOWN, never a verdict assembled from a
  component nobody wrote.
- **The `rc.9` ceiling is gone with the padding that motivated it.** Padding
  bought a naive STRING sort, which the candidate cannot survive in the third
  component: `0.5.10.0` string-sorts below `0.5.9.0` however the tail is
  padded. A tenth candidate is now just `0.5.10.<n>` and sorts correctly under
  numeric comparison — and that comparison has NO ceiling of its own, because
  it reads the digits rather than converting them. Through `Number`, two
  candidates one apart above `Number.MAX_SAFE_INTEGER` collapse onto a single
  value and a backward move reads as a rise off the tail alone. Comparing digit
  strings — longer is larger once leading zeroes are gone, equal lengths
  compare lexically — holds for every length the grammar admits, so no bound
  had to be chosen and none can be outgrown.

  **The TAIL is bounded, and the asymmetry is the point.** A release arrives
  as a string and keeps its digits, so refusing a large one would discard
  information the tool still has. An ordinal arrives as a JSON *number*: past
  `2^53` its digits were destroyed by the parse, and past `1e21` `String()`
  stops emitting digits at all — `1e+21` read as a digit string is five
  characters, which a length-first comparison ranks BELOW a twenty-one digit
  one. So a tail outside the safe integer range is UNKNOWN. Bounding is the
  honest answer exactly where the digits are already gone, and the wrong one
  everywhere they survive.

  **AND ORDERING HAS ONE HOME: `tools/buildversion.mjs`.** `versionTuple` and
  `compareVersions` answer "which of these two builds is newer" for everything
  that asks — row H whether or not the release moved, and
  `about-changelog`'s `stampKey`, which keeps only the one fact that is its own
  (the legacy/new *scheme* element separating `0.5.0-rc.4.1956` from `0.5.4.0`
  within one candidate). Nothing else re-parses a release or re-coerces a
  component. This is row B's rule — NO SECOND COPY — applied to a rule rather
  than a value, and it was learned the expensive way: the changelog carried a
  parallel implementation, and four consecutive review rounds fixed the gate
  while the same defects stayed live in the copy, until the two tools certified
  opposite answers about one pair of stamps. A stamp the shared grammar cannot
  order is REFUSED by the changelog, never skipped — a check that goes quiet on
  the input it cannot judge is the failure this whole section is about.
- **The ordinal is no longer the commit count.** `bumpOrdinal` was
  `max(recorded + 1, rev-list --count)`; a per-candidate counter cannot be the
  commit count because it resets, so it is `recorded + 1` and nothing should
  read it as an approximation of history length. The digest still identifies
  the tree exactly.
- **The recorded release rides in `buildordinal.json` beside the ordinal**, and
  row F locks it: a count within a release whose release is unnamed is a number
  with no subject, and a hand-edit of that field alone would license a restart
  the tree never earned.

**One cost, stated rather than discovered.** The patch number of the release
being auditioned no longer appears, so a shipped `0.5.0` would sort BELOW the
`0.5.4` that led to it. A release under this scheme must be numbered past its
last candidate. Raised with the owner when the directive was given; his call.

CHANGELOG receipts for the closed candidates `rc.1`–`rc.3` are restated in the
new notation. The `0.4.0.<ordinal>` line keeps its ordinals — that line was
never candidate-scoped — and `0.5.0-rc.4.1956`, the build the scheme changed
under, keeps the stamp its artifact actually wears. The projector accepts both
notations, because receipts are history and a scheme change must never make
them unparseable.

A receipt written in the pull request that ships its change cites the ordinal
its own projection rebuild produces (current ordinal plus one); `--write`
allows exactly that one build ahead while projecting, the plain check never
does, and the rebuild that follows makes the box and the receipt agree. Any
later rebuild on the branch re-points the receipt the same way (CHANGELOG.md
header).

Saves are not invalidated by a stamp change: on load, a run whose
`contentVersion` differs is re-stamped when every id it holds still resolves,
and archived with a named reason only when one does not (`engine/save.js`).

## The automatic bump (owner, 2026-11-01)

`.github/workflows/version-advance.yml` runs on a push to `release` (candidate
+1, tail to 0: 0.7.2.93 → 0.7.3.0) or to `main` (MINOR +1, candidate and tail to
0: 0.7.3.x → 0.8.0.0) or, since 2026-11-07, `test` (a **build** bump: the triple stays and the
ordinal rises by one, 0.7.4.30 → 0.7.4.31, nothing reset). It runs `tools/version-advance.mjs`, which rewrites only
the `version:` literal and the `// version-advance:` marker beside it in
`src/content/index.js` (plus the `SERIES` constant in `tools/release-series.mjs`
on a minor bump), then writes the box through `bumpOrdinal`, which restarts the
ordinal at 0 (a build bump calls `bumpOrdinal(root, { force: true })`, which adds 1 even when
the tree's digest did not move and never resets while the release string is unchanged; the
default call never forces). It commits to `dev` as `version-advance: <triple> after
<release|main|test> <source sha> [version-advance]`, with a trailer
`Version-Advance-Event: <id> <timestamp>`. A session never hand-edits the triple
for these three events. `build-stamp.yml` skips the commit by author and the
`[version-advance]` subject, whichever branch it names. MAJOR stays a hand edit.

### Version advance: the cursor model

The cuts come from the repository activity feed, not from workflow run history:
`GET /repos/{repo}/activity?ref=refs/heads/release` (and `main`, `test`) lists every
update of those refs whether or not a workflow ran for it. `tools/version-advance.mjs --plan`:

- **Cursor.** The newest `Version-Advance-Event` recorded on `dev`, ordered by
  (timestamp, id). Events at or before it are never reconsidered. With no record
  yet, the floor is `SINCE` in the tool, set to `2026-10-31T18:56:00Z`, just before
  the release cut to 0.7.2 (activity event 48504741615 at 18:56:02Z), so the first
  run after merge replays that one cut and takes dev from 0.7.2 to 0.7.3. Copies of
  one event in the feed (same ref, before, after and timestamp, different ids) are
  one cut, under the lowest id.
- **Plan.** Every later event on `release`, `main` or `test` of type `push`,
  `force_push`, `pr_merge`, `merge_queue_merge` or `branch_creation`
  (`branch_deletion` is dropped), oldest first. Release then main gives 0.8.0 from 0.7.2;
  main then release gives 0.8.1; a `test` event between them adds only a build bump and changes
  neither result. The workflow applies them in that order, each as one
  commit, skipping any whose event id `dev` already records, so a re-run or a race
  never bumps twice.
- **`test` events** count only after `TEST_SINCE` in the tool (`2026-11-08T21:40:47Z`, inclusive; activity `49495690958`, captured while Test was frozen for activation): the cursor
  alone would replay every `test` push since the last release or main record the day this merged.
  Capture the latest historical Test event while Test is frozen for activation, and recheck
  that history just before merging the enabling change so the cutoff cannot drift. A re-delivered `test` push is
  the same event id (or a copy under the lowest id), so it records once and never bumps twice.
- **Open PRs after a test bump.** Each `test` bump moves `buildordinal.json` on `dev` without a build-stamp run, and open PRs carry only `changelog.d/` fragments, so they do not conflict; `node tools/jev.mjs devmerge` brings an older PR current.
- **Bot-only events** (every commit in the event's own before..after is a
  github-actions[bot] commit) write no record; they are re-checked on each run from that
  event's own range, so nothing ages out. The range is read with `git log`, else after
  `git fetch origin <before>`, else from the compare API; if all fail the job fails.
- **Dispatch.** `workflow_dispatch` takes no input: it runs the same plan from any head, so
  a manual run recovers every lost cut in order.
- **Fail closed (nothing is written).** On a push the pushed `after` sha must appear in the
  feed: if it does not (feed lag) the job retries five times (10 s to 80 s) and then fails. If
  `dev` has records and the feed no longer shows the cursor event (it ran out, or passed it)
  the job fails with an error. Re-run the workflow once the feed catches up.
- **Permissions.** The activity API needs only `contents: read`; the job already has
  `contents: write` for the push to `dev` and `actions: write` for the preview dispatch.

**Note, 2026-11-07.** That day's run replayed the 10-31 release cut (feed event 48504741615)
because `parseRecords` never recognised a record below HEAD: the `%B%x1e` split leaves a leading
newline on every later message and `SUBJECT` is anchored. Dev went 0.7.3 -> 0.7.4 -> 0.7.5 for
one cut. The parser now strips leading whitespace, and the owner reset dev from 0.7.5 to 0.7.4 by
hand that day, keeping the build ordinal (18). Branch `fix/VersionAdvanceReplay`.

## Mechanics of a hand bump (MAJOR only now; one PR, one commit sequence)

1. Edit `contentBundle.version` in `src/content/index.js` — the only edit.
2. Add the CHANGELOG receipt naming the PR and, per convention, the ordinal
   as committed at that merge.
3. `node tools/about-changelog.mjs --write` (regenerate the projection).
4. `node tools/launch.mjs --build-only` (rebuild root + build/ + dist/
   locally; since 2026-09-26 the HTML it writes is not committed, only the
   box it moves — see "Builds are not committed" below).
5. `node tools/buildversion.mjs --check` and `node tools/verify-shipped.mjs`
   must both pass in the same tree that gets pushed; CI runs both again
   against its own build of that tree.

A bump PR may carry the milestone it stamps, or stamp an already-merged
milestone by itself; it never carries unrelated work.

## Builds are not committed (2026-09-26)

Owner, 2026-09-26: "Remove builds from the merge and let a pipeline build it
when pushed to test." The repository ran out of Git LFS budget: every rebuild
uploaded a new `AshenSpire.html` (~255 MB) and `AshenSpire-mobile.html`
(~29 MB) in three homes each, and every push carrying a new LFS object is now
refused. This section is the contract for what replaces that. It changes
where the HTML lives, not what a version means: the stamp, the ordinal rule
and the receipt rule above are unchanged.

**What a commit carries, and what it does not.**

| Committed on `dev` (and every branch after promotion) | Not committed: built by CI, ignored by git |
|---|---|
| the source tree | `AshenSpire.html`, `AshenSpire-mobile.html` |
| `buildordinal.json` (the box) | `build/AshenSpire.html`, `build/AshenSpire-mobile.html` |
| `src/content/changelog.generated.js` | `dist/AshenSpire.html`, `dist/AshenSpire-mobile.html` |
| the CHANGELOG.md receipt | |

*(Since docs/EXTERNAL-ASSETS-PLAN.md step 8e the mobile file is retired, and
the build is one tree: the pack-shaped `AshenSpire.html` with `asset-base.json`,
`packs/` and `objects/` beside it, and the light single file at
`download/AshenSpire.html`, in both `build/` and `dist/`; the root alias is the
light single file. `.gitignore` ignores every HTML under `build/` and `dist/`
and the pack trees beside them.)*

`.gitignore` lists the six; `.gitattributes` loses their LFS rules;
`tools/verify-shipped.mjs` fails if any of them is tracked again. A `dev`
clone needs no Git LFS. The legacy preview files and everything under
`assets/` are untouched by this change.

**The ordinal stays a committed counter.** `buildordinal.json` is still the
box, still written only by `bumpOrdinal` (through `tools/bundle.mjs`, or a
box-only entry point that runs the same function without bundling), still
moved only when the source digest moves. A receipt is still written in the
pull request that ships the change, at the box's ordinal plus one, and
`about-changelog --check-order` still compares numbers that exist in the tree
at merge.

- *Why not let CI assign the ordinal at build time.* A CI-assigned number
  exists only after the merge, so a pull request could not carry its own
  receipt (`receipts.mjs --check --pr auto` would have nothing to read), a
  bot would have to commit the number back to `dev` after every merge, and
  `--check-order` would be ordering numbers no reviewer saw. The committed
  counter keeps every receipt truthful before the merge, with no new moving
  part.
- *The cost, stated.* `buildordinal.json` still conflicts between two open
  pull requests, and each still re-points its receipt after a base merge, as
  it does today. Writing the box no longer needs the 255 MB bundle: the
  digest is a function of the source alone (`sourceDigest`).
- *What proves the box is honest.* CI builds the commit and requires the build
  to change nothing committed (`git diff --exit-code`): a box that disagrees
  with its source would be rewritten by that build and fail the job. A
  rebuild of an unchanged tree is byte-identical (`tools/rebuild-matches.mjs`),
  so a build is named by its commit and digest, and the artifact is that build.

**Where CI builds, and why each branch.** Every build is the ordinary
`node tools/launch.mjs --build-only` on a Linux runner, followed by the gates
that read a build. Artifacts are named `<branch>-standalone-<commit>` and
hold both editions.

| Trigger | Why it builds | What it keeps |
|---|---|---|
| pull request into `dev`, push to `dev` | the gates that read a bundle (`verify-shipped`, `buildversion --check`, the bundler parse gate, the tests that open the HTML) must see one, and a reviewer plays the PR's own build | `dev-standalone-<commit>`, 14 days (today's `dev-preview.yml` retention) |
| **push to `test`** | the owner's request: the playtest build QA receives on each `review → test` promotion (`dev → test` before 2026-11-07) | `test-standalone-<commit>`, 30 days |
| push to `release`, push to `main` | Pages publishes those sections (a push to `release` publishes the site, owner, 2026-10-11, once the `github-pages` environment admits `release`), and the release gate (`ci.yml` on push to `release`) reads a build | `<branch>-standalone-<commit>`, 90 days (GitHub's maximum) |

A check that used to read a committed build now builds on demand in the same
job, or downloads the artifact of the same commit. **A missing build is a
failure, never a skip**, and no check is deleted or weakened by the move; a
pull request that moves a check's coverage says where it went.

**How Pages gets its builds.** `tools/pages-site.mjs` keeps walking `dev`,
`test`, `release` and `main` and keeps its addresses
(`/<branch>/<ordinal>/`, `/<branch>/latest/`). For a commit after the
cutover it reads the build from that commit's `<branch>-standalone-<commit>`
artifact through the Actions API (`actions: read`), instead of from git
history; for a commit before the cutover it keeps reading history, where the
LFS objects already exist. A commit whose artifact has expired is left out
and the branch's index says so, rather than being skipped in silence. The
publication rules in the header of `pages-builds.yml` are the ones that say so: a push to `dev` or `release` publishes, `test` and `main` do not (main only on the owner's dispatch).

- *Why artifacts, not GitHub Releases.* Release assets never expire and need
  no LFS, but creating a release is owner-only (CONTRIBUTING.md,
  *Coordination and release boundary*). Artifacts need no new permission; the
  price is that a build older than its retention drops off the site.

**`release` and `main`** keep their committed copies until the owner's next
`dev → release` promotion, which carries the deletion (a deletion uploads no
LFS object, so it is not refused). Nothing here merges to either branch.

**The measurable test** (`docs/FINISH.md` §12): a pull request into `dev`
changes no generated build file, and a push to `test` produces a playable
`test-standalone-<commit>` artifact whose Settings → About stamp equals the
box of that commit.

## MAJOR and the release gate

`1.0.0` is not a size judgement — it is the release-governance event: the
separately-governed release status leaving RED, with whatever checklist that
decision carries (the CI matrix question in `.github/workflows/ci.yml`
included). After 1.0.0, MAJOR moves only for a save-compatibility break or
the removal of a shipped gameplay system.

## What never moves the release triple

Rebuilds, docs, evidence, agent-ops changes, test additions, refactors,
dormant candidates, and behavior-preserving ports — however large. If a
change of this kind feels like it deserves a stamp, the stamp it deserves is
its CHANGELOG receipt, which already names the PR and the ordinal.

## Engine contracts and game builds

- **Contract majors:** every `engine/contracts/*.schema.json` names its major in `$id`.
  - A removed property, a newly required one or a narrowed type needs a higher major.
  - Old data then needs an upgrader, as `ashen.commands@1` has for `@2`.
  - `node tools/contract-diff.mjs --check` compares each contract with `origin/dev`.
- **Engine pin:** `engine/engine.json` holds the engine version.
  - A game's `game.json` pins the majors it runs on: `"engine": ">=2 <3"`.
  - `node tools/build-game.mjs` refuses a game whose range leaves out the engine.
- **Game build version:** `games/<id>/build.summary.json` carries `build`.
  - It is `MAJOR.MINOR.PATCH.BUILD`, read from `buildordinal.json`.
  - build-stamp rewrites it on dev, so `--check` ignores a stale `build`.
