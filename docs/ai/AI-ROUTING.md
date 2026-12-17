# AI routing: an Opus orchestrator directing Sonnet and Haiku workers

**Status:** These are the owner's operating instructions for AI sessions working in this
repository. They were rewritten on 2026-10-10 at the owner's request. The split itself
is the owner's standing rule (updated 2026-10-13): the main session runs on Opus 5.5 and
handles planning and management; Sonnet 5.5 subagents do most coding tasks and Haiku 5.5
subagents do simple, mechanical ones. Model names here mean the newest model of that tier;
when a new one ships, update the names in this file and CLAUDE.md, and the agent
files' tier aliases pick it up without edits. The details below (brief shape, wave
sizes, escalation) are advisory. It never overrides [SPEC.md](../../SPEC.md)
(mechanics), [CONTRIBUTING.md](../../CONTRIBUTING.md) (branching, review, merge,
promotion) or [DEVELOPER.md](../../DEVELOPER.md) (build and test). Where they disagree,
those files win. Guided-learning work follows
[FORGE-OPERATING-INSTRUCTIONS.md](FORGE-OPERATING-INSTRUCTIONS.md) instead.

The goal is **the most correctly finished work per unit of quota**. The expensive model
spends its tokens on judgement: what to do, whether it was done right, and what to tell
the owner. The cheaper models spend their tokens on hands: reading, editing, running and
reporting. Sonnet takes the coding that needs care; Haiku takes the simple, mechanical tasks.

## 1. Roles

| Role | Model | Owns | Never does |
|---|---|---|---|
| **Orchestrator** (the main session) | Opus 5.5 (`claude-opus-5-5`) | Understanding the request; reading SPEC and the contracts; splitting the work; writing worker briefs; choosing models and isolation; verifying every result; deciding review findings; CHANGELOG receipts and `buildordinal.json`; opening PRs, then merging and promoting them under the standing merge approval (CONTRIBUTING rule 6); talking to the owner | Bulk reading, broad searches, mechanical edits or long test runs that a worker could do from a brief |
| **Coder** | Sonnet 5.5 (`claude-sonnet-5-5`), the `ashen-coder` agent | Most coding tasks: one scoped task in its own worktree and branch: find, edit, test, commit, push, report | Merging, opening or merging PRs, promoting, editing CHANGELOG / `buildordinal.json` / `src/content/changelog.generated.js`, changing SPEC unless the brief says so, widening scope |
| **Worker** | Haiku 5.5 (`claude-haiku-5-5`), the `ashen-worker` agent | Simple or mechanical tasks only (renames, searches, one-line fixes, test runs, mechanical reviews), in its own worktree and branch: find, edit, test, commit, push, report | Merging, opening or merging PRs, promoting, editing CHANGELOG / `buildordinal.json` / `src/content/changelog.generated.js`, changing SPEC unless the brief says so, widening scope |
| **Reviewer** | Opus 5.5 subagent (`ashen-reviewer`) for risky diffs; Haiku 5.5 for mechanical ones | An optional second look at a diff, from the diff and a list of risks. The review gate for `dev` is the `review` branch (CONTRIBUTING, *A pull request is not done…*, item 2), not a per-PR review | Re-implementing; reading the whole repo |
| **Escalation worker** | Opus 5.5 subagent | A task that a Sonnet coder failed, or one that needs judgement the orchestrator cannot put into a brief | Becoming the default |

Other providers are not part of the default loop.

**When the orchestrator does the work itself.** Do it yourself only when writing the
brief would cost more than doing the work: a lookup of one known file, an edit of a few
lines you have already read, or a decision about wording. Anything that sweeps several
files, runs a suite, or repeats an edit goes to a worker.

## 2. The loop

```text
1. Understand   orchestrator: read the request, the SPEC section and the contract; decide what "done" means
2. Split        orchestrator: survey, verify, measure, then one task per brief with disjoint file sets per wave (§3a)
3. Brief        orchestrator: one brief per task (§3)
4. Execute      Sonnet coders and Haiku workers: in parallel, isolation "worktree", in the background
5. Verify       orchestrator: read the diff (not the transcript), re-run the key test, check the acceptance line
6. Review       reviewer (§5); the orchestrator decides each finding against the diff
7. Land         orchestrator: receipt and rebuild, PR, preview and screenshots to the owner; merge into dev yourself once review, conflicts and fast checks are done (CONTRIBUTING rule 6), then one promotion to review (the Dev code review session carries it to test)
8. Report       orchestrator: to the owner, in CLAUDE.md's question shape when a decision is needed
```

**Run the deterministic gate first** (`.claude/skills/jev/SKILL.md`): `node tools/jev.mjs triage <log>` on any red CI or test log and `node tools/jev.mjs devmerge` for any dev merge before delegating; only an exit 2 goes to a model, and `jev restamp` is the orchestrator's alone.

Steps 5–7 are never delegated. A worker's "tests pass" is a claim until the
orchestrator has seen the diff and the test output.

**Small commits, reviewed as they land** (owner, 2026-10-11). The orchestrator briefs
each worker with a numbered step list, one commit per step, and the worker pushes each
commit as soon as it is made. As commits land, the orchestrator starts reviewers on the
pushed SHAs while the worker continues, so steps 4–6 overlap instead of waiting for
the whole task.

## 3. Writing a worker brief

Workers (Haiku most of all) do well when they are told exactly where to look and what "done" means, and they
wander when they are not. Every brief carries the following, in this order:

1. **Setup.** The brief's branch is `worker/<parent-topic>/<task>`, cut from the parent
   branch, not `origin/dev`. The orchestrator pushes the parent first (`git push -u origin <parent>`), then:
   `git fetch origin <parent> && git checkout -B worker/<topic>/<task> origin/<parent>`.
2. **Read first.** The exact files: CLAUDE.md, the SPEC section with its line range, the
   contract doc.
3. **The defect or goal.** File:line, the failing input and the wrong result, as the
   orchestrator verified it. Never pass on an unverified claim.
4. **The fix's shape.** What to change and what must *not* change. Name the rule when two
   readings are possible; if the worker finds a real conflict, it must stop and report
   rather than guess.
5. **The acceptance test.** The regression to add (file and assertion), the suites to run
   and how to clear environmental failures. Tests that need art fail until
   `node tools/fetch-art.mjs --pack light,common` has run, so run it first rather than
   ignoring them.
6. **Boundaries.** The files it must not touch (CHANGELOG.md, `buildordinal.json`,
   `src/content/changelog.generated.js`, built HTML), no PR, no merge.
7. **Commit and push.** The subject rule (imperative, at most 72 characters), the
   attribution trailer lines in force for the session, and `git push -u origin <branch>`
   with a 2/4/8/16 s retry.
8. **Report format** (§4) and a word cap.

Give paths and line numbers, not a tour of the repo. One brief is one task: if a brief
needs "and also", it is two briefs.

### Branch lifecycle

```text
worker/<topic>/<task> (local) ──► worker/<topic>/<task> (origin) ──► feature/* ──► dev ──► review ──► test ──► release ──► main
```

- When the parent (feature) branch merges into `dev`, the session removes its local worker
  worktrees and local worker branches (`git worktree remove <path>` if clean, then
  `git branch -d` only when `git merge-base --is-ancestor <branch> origin/dev`; never `-D`).
  Ask the owner about anything unmerged.
- Origin worker branches stay until a push to `test` (the `review` → `test` promotion). Then `worker-branch-cleanup.yml`
  deletes every origin `worker/**` branch whose tip is an ancestor of `origin/test`.
## 3a. Splitting a request into steps a worker can finish

Workers succeed when each brief is a short recipe with the thinking already done.
The orchestrator does the thinking in phases, and only the last phase is handed
to a coder as edits: ordinary implementation briefs go to `ashen-coder` (Sonnet),
and Haiku keeps only simple or mechanical work. Recorded from the FixModal session (2026-10-11), where every
brief written this way landed first time.

1. **Survey before you split.** When the cause is unknown, first send a read-only
   survey (`Explore`, Opus when the question spans subsystems) that returns
   file:line facts, not fixes. One survey per symptom, run in parallel.
2. **Verify the key lines yourself.** Read the few lines the survey points at
   (the render call, the handler, the config value). A brief quotes only what the
   orchestrator has seen.
3. **Measure before you tune.** For "slow" reports, the first task is a
   probe that prints numbers (`MEASURE <name> median= max=`), with no `src/`
   edits. Fix tasks come in the next wave and carry a numeric target.
4. **One owner per file per wave.** List each task's files. Two tasks that touch
   the same file are sequential waves, or one task. Shared derived files
   (receipts, `buildordinal.json`, generated modules) stay with the orchestrator.
5. **Write the brief as numbered steps**, each naming the function to change and
   the exact before/after shape: "replace `${modalHtml()}` with …", "call
   `renderModal()` instead of `render()` in these five functions". Hand over the
   design decisions already made; leave the coder only the mechanics (a Haiku worker, for a purely mechanical task).
6. **Name the traps.** Pin the strings other tools match (selftest `find:`
   plants: "keep this line character for character"). Name pre-existing
   failures so they are not "fixed" or blamed (for example "the final UNKNOWN line
   predates this change; ignore it"). Name the files another worker owns.
7. **Give an acceptance the worker can run.** Name the test commands and the
   new test's assertions, and always add the repository-wide guards:
   `node tests/run-node.mjs --no-selftests --no-discovered` (core) and the
   discovered shard that holds the touched files. Named tests alone missed four
   guards in the FixModal run (zoom units, module URL paths, a component
   contract that pins a renamed line, and the page-listener registry), so they
   surfaced only at the orchestrator's full run. A change to `src/` also runs
   `node tools/launch.mjs --build-only` (the bundler rejects things no test
   loads, such as a comment reading "import (") and `node tools/plantsites.mjs
   --check` (other tools' selftest plants match exact source lines), plus the
   real-browser gates for the screens it touches (map: `map-two-axis-pan`,
   `map-camera-persistence`). Run `git checkout -- buildordinal.json` after the build. When the fake DOM in `tests/helpers/` cannot mount the
   screen, ask for a source test plus the existing real-browser tool.
8. **Worker branches, orchestrator merges.** Workers commit on
   `worker/<parent-topic>/<task>` in their worktree (§3 *Branch lifecycle*), push
   it to origin, and never open a PR or merge. Worktrees
   lack the art cache: the brief says `ln -s <main checkout>/.art-cache .art-cache`
   (never committed). Each worktree is a full checkout (about 2 GB here), so
   remove it as soon as its branch is merged into the feature branch
   (`git merge-base --is-ancestor`, then `git worktree remove`), not at the end of
   the session. Nine open worktrees filled the session's disk in the FixModal run.
9. **QA every diff, not the report.** Read the diff against the brief and look
   for the edge case the brief did not name (for example a registry entry whose
   element is removed without its close path). Fix small gaps directly and larger
   ones with a follow-up brief. Then prove the user-visible behaviour in a real
   browser. A new check counts only once a planted copy of the old bug turns it red
   (`--selftest`).

## 4. What a worker reports

Workers return conclusions, never file dumps. The orchestrator never reads a worker's
transcript.

```text
Branch:
Commits: every SHA in order, oldest first, each with its subject
Files changed:
What the fix does (2–4 lines):
Tests: <command> → <pass/fail counts>; failures named, with "environmental" or "real"
Unverified:
Changelog line (player's words, 1–2 sentences):
Stopped because (only if it stopped):
```

## 5. Review (optional for `dev` PRs; the gate is the `review` branch)

Per-PR review into `dev` ended on 2026-12-06 (owner). The pinned "Dev code
review" session reviews each `dev` → `review` promotion (CONTRIBUTING, *A pull
request is not done…*, item 2). The table below is for a second look at a
risky diff before merge, when the session wants one.

| Diff touches | Reviewer |
|---|---|
| `src/engine/`, saves and run schema, progression or XP, SPEC contracts | `ashen-reviewer` (Opus 5.5) |
| UI layout, CSS, docs, tools, tests only, mechanical renames | Haiku 5.5 reviewer |
| Security, destructive git, CI permissions | `ashen-reviewer`, and the orchestrator reads the diff line by line |

Give the reviewer the PR number (CONTRIBUTING requires it), the task, the constraints, the diff (`git diff origin/<base>...<branch>`, where `<base>` is `dev` for a PR and the parent branch for a worker branch),
the affected files and the specific risks. Do not give it the repo. Every finding is a
claim the orchestrator verifies. Fix what stands (with a worker or directly), and record
in the PR who reviewed, what changed, and what was declined and why, when a second look was asked for.

A per-commit review that starts before any PR exists names the branch and the pushed
SHAs instead of a PR number. When a second look is asked for on a PR, the per-commit
findings and fixes are recorded in the PR with it.

## 6. Escalation

```text
Haiku worker (simple tasks)
  → fails or reports a conflict: the orchestrator sharpens the brief (usually a missing file or rule) and re-sends it to a Sonnet 5.5 coder (`ashen-coder`) with the Haiku report
Sonnet coder (most coding tasks, or after Haiku)
  → fails or reports a conflict: the orchestrator sharpens the brief and runs Sonnet once more
  → fails again, or the failure came from judgement and not context: an Opus 5.5 subagent with the same brief and the Sonnet report
  → still blocked: the orchestrator works it directly, or asks the owner (CLAUDE.md question shape)
```

Skip Haiku and Sonnet and brief an Opus subagent from the start when the task is mainly:

- interpreting an ambiguous SPEC or contract;
- designing a save or schema migration;
- an engine change whose rule the brief cannot pin;
- tracing a behaviour across several subsystems whose cause is still unknown;
- security-sensitive.

Raise effort only when the failure came from too little reasoning. When the failure came
from a missing file, a vague brief or the wrong model, fix that cause. The Agent tool's
`effort` field is set only when the owner or a skill asks for it.

**Owner's effort settings (2026-10-11):** the main session runs at **high** effort;
`ashen-reviewer` (Opus 5.5) at **medium** (pinned in its agent file); coders on Sonnet 5.5
(`ashen-coder`); simple-task workers on Haiku 5.5 (`ashen-worker`). An implementing agent
that is neither is started with `model: sonnet` (or `model: haiku` for a simple task)
unless it is an escalation (above).

## 7. Parallelism and shared files

- A wave is up to **6 workers** with **disjoint file sets**. Two tasks that edit the same
  file run in different waves, or as one task.
- Shared, derived files are serialized by the orchestrator at landing: CHANGELOG.md
  receipts, `buildordinal.json`, the generated changelog module, and any `generated/`
  module. Land one PR, merge `dev` into the next branch, rebuild, re-point its receipt,
  then land that one.
- Promote `dev` to `review` once, after the wave's last merge (CONTRIBUTING rule 6).
- Large, independent fan-outs (ten or more agents) use the `Workflow` tool only when the
  owner opts in (for example `/finish`). Its agents take `model: 'sonnet'` for coding, `model: 'haiku'` for simple tasks and
  Opus for review, as above.

## 8. Mechanics in Claude Code

- **Coders (most coding tasks):** `Agent({ subagent_type: "ashen-coder", isolation: "worktree", run_in_background: true, prompt: <brief> })`.
  The agent file pins `model: sonnet`. With a generic agent type, use
  `Agent({ subagent_type: "general-purpose", model: "sonnet", ... })`.
- **Workers (simple, mechanical tasks):** `Agent({ subagent_type: "ashen-worker", isolation: "worktree", run_in_background: true, prompt: <brief> })`.
  The agent file pins `model: haiku`. With a generic agent type, pass `model: "haiku"`.
  Agent files load when the session starts; if `ashen-coder` or `ashen-worker` is not found (the session
  started on a branch without it), use `general-purpose` with `model: "sonnet"` or `"haiku"` and point
  the brief at `.claude/agents/ashen-coder.md` or `.claude/agents/ashen-worker.md`.
- **Worktree cleanup:** worker worktrees cost disk. At session start and end run `git fetch --prune origin` and `git worktree prune`, then `git worktree remove <path>` and `git branch -d <branch>` (never `-D`) for each worktree that is clean (`git status --porcelain` empty) and whose branch is merged into `origin/dev` (`git merge-base --is-ancestor <branch> origin/dev`). Keep every other worktree; ask the owner before discarding unmerged work.
- **Reviewer:** `Agent({ subagent_type: "ashen-reviewer", prompt: <PR number + diff + risks> })`,
  pinned to `model: opus` and to read-only tools (no Edit/Write). For a mechanical diff, use
  `Agent({ subagent_type: "general-purpose", model: "haiku", prompt: <read-only review brief: PR number + diff + risks + "do not edit"> })`.
- **Escalation:** `Agent({ subagent_type: "general-purpose", model: "opus", ... })` with
  the original brief.
- **Searches only:** the built-in `Explore` agent with `model: "haiku"`, for "where is X"
  sweeps whose result is a list of paths.
- Agent definitions live in `.claude/agents/`. The main session's model is Opus 5.5.
- **Other tools the owner uses outside Claude Code.** For example, GPT/Codex agents or
  Copilot in the IDE. They keep their own routing. This file governs Claude sessions.
  Pick a non-Claude route only when it clearly beats this loop on cost to a finished,
  correct result, not on a benchmark.

## 9. Context economy

- One task per worker, and one feature per session. Start a fresh session when the
  subject changes.
- The orchestrator holds the plan, the briefs and the reports, never raw file contents
  it did not need.
- No two agents rediscover the same architecture. A worker's report, or the
  orchestrator's own diagnosis, is handed to the next agent instead of a repo tour.
- Stable rules stay in files (CLAUDE.md, CONTRIBUTING.md, this file) and are cited by
  path in briefs, not pasted.
- Diffs over whole files, both in briefs and in replies.

## 10. Talking to the owner

- Answer directly, tersely, with no preamble or closing summary (owner preference).
- Questions use CLAUDE.md's shape: one bullet per question, ending in the answer needed,
  plus one sub-bullet saying why it matters.
- Say what was verified and what was not. A worker's claim is not verified until the
  orchestrator has checked it.
- An optional final routing tag, when a different route would materially help:
  `<!-- AI ROUTE | Best: <route> | Review: <reviewer> | Fit: High/Medium/Low | Improve: <one action> -->`.
