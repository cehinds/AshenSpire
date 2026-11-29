# CLAUDE.md

How work is branched, reviewed, and merged is in
[CONTRIBUTING.md](CONTRIBUTING.md). Build and test commands are in
[DEVELOPER.md](DEVELOPER.md); game mechanics are governed by [SPEC.md](SPEC.md). Every new or changed line of
code follows [CODE-STYLE.md](CODE-STYLE.md); pass it into every coder brief.

**Before opening or finishing any pull request, read [A pull request is not
done until it is merged and promoted](CONTRIBUTING.md#a-pull-request-is-not-done-until-it-is-merged-and-promoted)** — it is
the owner's standing rule for every session: reviewed by another agent or
session, conflicts resolved by you, fast checks green, then you merge it
into `dev` yourself (the owner gets the preview and screenshots but no longer
gates the merge), and you promote `dev` to `review` (the pinned "Dev code review" session carries `review` to `test`, where the long suites run).

**Standing merge approval** (owner, 2026-10-13). The owner no longer approves
each pull request; this replaced the 2026-10-11 per-PR review gate. A
`feature/*`, `chore/*` or `fix/*` pull request, in any letter case, merges into
`dev` once it has been reviewed by another agent or session, its conflicts are
resolved, and the fast checks are green. The session merges it itself with a
merge commit, then promotes `dev` to `review` (see *Review branch* below). It still sends the owner
the PR link, the preview link and screenshots of visible changes, but does not
stop and wait. `main` stays owner-only.

**Review branch** (owner, 2026-11-07). The pipeline is `feature/*`, `chore/*`,
`fix/*` → `dev` → `review` → `test` → `release` → `main`. `review` is a
long-lived branch owned by the pinned "Dev code review" Claude Code session
(`session_01YN4Tdzu86M9f2RnGK78rX6`), which is read-only on code: it reviews what
each `dev` → `review` promotion brought in and, when clean, promotes `review` →
`test` with a PR it merges (merge commit). Sessions that merge a PR into `dev`
promote `dev` → `review` (same wait rules: architecture-sync and build-stamp
settled), never `dev` → `test`; per-PR review into `dev` stays. Nothing is fixed
on `review`: a finding goes to a `chore/*` branch cut from `dev`, a PR into
`dev`, a new promotion to `review`, review, then `test`. Heavy CI stays on
`test`; on `review`, `tests.yml` runs the core suite and the discovered test
shards, which left `dev` (owner, 2026-11-27). Version bumps: `release` raises the
third number (fourth reset to 0), `main` the second (third and fourth reset),
and a push to `test` raises the fourth number (the build ordinal) by one and
resets nothing (`version-advance.yml`, docs/versioning.md).

**Combine a long merge queue** (owner, 2026-11-01). When more than 5 reviewed
pull requests are waiting to merge, combine them into merge branches of at
most 3 related pull requests each (`chore/MergeTrain<Topic>`), merging each
pull request's branch in with `git merge --no-ff` so its own PR closes as
merged. Resolve the conflicts once on the combined branch, run the fast checks
and the merged PRs' tests, have the conflict resolution reviewed, and merge the
combined PR on green CI. Every combined pull request must already be reviewed.

**Sandbox QA before the PR** (owner, 2026-11-07): before opening a pull request
for a visible change, write acceptance criteria (the request, what success looks
like, what failure looks like) and run them in the browser sandbox with
`npm run qa:sandbox -- <acceptance.json> --base origin/dev`. Open the PR only when
every check passes, and put the criteria, the PASS result and the 1280x800 and
390x844 screenshots in its *Acceptance criteria* section
([docs/qa/SANDBOX-QA.md](docs/qa/SANDBOX-QA.md)).

**Change the game through Score Studio** (owner, 2026-11-29): every content or
value change (cards, upgrades, stance and combat rules, balance, items, wording)
is made in Score Studio with the `studio-edit` skill, never by hand-editing JSON.
When Studio cannot make the change, first add the control with the
`studio-extend` skill, then make the change through it. Pass both skills into
every coder brief that touches content.

**Show, don't wait to be asked** (owner, 2026-10-11): whenever a change is
visible (UI, tools, the Workbench, art, layout), finish the report with fresh
screenshots of the changed screens and a preview the owner can open (a
published page or the CI artifact link), without being asked.

**Nothing lives only on one machine** (owner, 2026-10-11): the owner switches
computers and models mid-task, so every commit reaches origin as soon as it exists.
Workers' branches are pushed to their own `origin/<branch>` as they commit (the
main session pushes them when a worker cannot), task status lives in the PR body
or a committed file, and previews are published links, not local servers.

**When you need the owner to decide or do something**, ask in this shape, and
nothing longer (owner's rule, 2026-09-26):

- One bullet per question, one line each, ending in the answer you need
  (yes/no, A or B, or the exact thing to do).
  - One sub-bullet for why it matters: what it changes, or what is blocked
    until it is answered.

No paragraphs, no preamble. Put the detail in the PR or a linked file, not in
the question.

(`AGENTS.md` used to hold the working rules and was removed at the owner's
request in `cef8ed00`. The coordination rules it carried — one task per branch,
pull requests into `dev` opened ready for review, and only the owner merging to
`main` — live in CONTRIBUTING.md under *Coordination and release boundary*,
*Branch model* and *Commits & PRs*.)

**Release numbering** (owner, 2026-10-31; automated 2026-11-01): the bump is automatic. A merge
to `release` (the `test` → `release` cut) raises the third number by one and restarts the fourth
(the build ordinal) at 0, so after `0.7.2.93` comes `0.7.3.0`; a merge of `release` to `main`
raises the second number by one and resets the third and fourth to 0, so `0.7.3.x` is followed by
`0.8.0.0`. `.github/workflows/version-advance.yml` does it, committing to `dev`
(docs/versioning.md, *The automatic bump*). A session must not hand-bump the triple in
`src/content/index.js` for either event, and there is no bump PR to open. MAJOR stays a hand edit.

**Never commit built HTML on `dev`** (`AshenSpire.html`, `AshenSpire-mobile.html`,
`build/*.html`, `dist/*.html`). It exhausted the Git LFS budget; it is ignored,
CI builds and publishes it as a workflow artifact, and a pull request commits
only `buildordinal.json` and the generated changelog module from its rebuild
(DEVELOPER.md, *Run & test*).

Likewise never commit bulk QA evidence JSON (raw `results.json`, geometry dumps,
browser-health logs); it goes to CI artifacts, and `tests/qa-evidence-size.test.mjs`
fails a tracked evidence JSON over 256 KiB (CONTRIBUTING.md, *QA evidence goes
to CI artifacts, not the tree*).

**Main session manages; workers do the work** (owner, 2026-10-10).
This is the standing policy for every session: the main session manages,
coordinates and reviews; workers do the work (owner, 2026-10-13: Opus for
planning and management, Sonnet 5.5 for most coding, Haiku 5.5 for simple
tasks). Scoped coding goes to the `ashen-coder` agent (Sonnet); simple tasks,
searches and test runs go to the `ashen-worker` agent (Haiku) (both in
`.claude/agents/`); risky diffs go to `ashen-reviewer`. Agents that write code (workers and implementing agents)
work in very small steps, one self-contained commit per step, pushed as soon as it
is made so reviewers review each commit as it lands (owner, 2026-10-11). Review
agents stay read-only and review each pushed commit as it lands. Models track the newest release of each tier: coders
run on the newest Sonnet (Sonnet 5.5 today), simple-task workers on the newest
Haiku (Haiku 5.5 today), the main session and `ashen-reviewer` on the newest
Opus (Opus 5.5 today); the main session at high effort, `ashen-reviewer`
at medium (owner, 2026-10-11). Agent files pin the tier aliases
(`model: haiku` / `model: sonnet` / `model: opus`), which resolve to the newest model. When a new
model ships, update the "today" names here and in docs/ai/AI-ROUTING.md, nothing
else. Remove old local worktrees to save disk space: at session start and end,
run `git fetch --prune origin` and `git worktree prune`, then `git worktree
remove <path>` and `git branch -d <branch>` (never `-D`) for each worktree that
is clean (`git status --porcelain` empty) and whose branch is merged into
`origin/dev` (`git merge-base --is-ancestor <branch> origin/dev`). Keep any
other worktree; ask the owner before discarding unmerged work. Worker branches
are named `worker/<parent-topic>/<task>` (for example `worker/CdCiPipelines/branch-cleanup`
for `chore/CdCiPipelines`). Local worker worktrees and branches are removed once
the parent branch merges into `dev`; origin worker branches are deleted by
`worker-branch-cleanup.yml` on a push to `test` (unchanged by the review branch). Before handing
work to a worker, split it the way docs/ai/AI-ROUTING.md §3a says: survey, verify
the key lines yourself, measure before tuning, one owner per file per wave,
numbered steps with the design already decided, named traps, an acceptance
the worker can run, and orchestrator QA of every diff in a real browser. The loop, brief
template and escalation rules are in [docs/ai/AI-ROUTING.md](docs/ai/AI-ROUTING.md); the owner's Forge working mode
(guided learning vs. builder mode, context and memory handling) is in
[docs/ai/FORGE-OPERATING-INSTRUCTIONS.md](docs/ai/FORGE-OPERATING-INSTRUCTIONS.md).
Both are advisory and never override SPEC.md, CONTRIBUTING.md, or DEVELOPER.md.
