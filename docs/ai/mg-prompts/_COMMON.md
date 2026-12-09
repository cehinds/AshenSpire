# MG prompts: common rules

Every MG prompt starts with: "Read `docs/ai/mg-prompts/_COMMON.md`, then do the prompt below."
This file is written for any model, including Haiku. Follow it literally.

## Repo

- Remote: `https://github.com/cehinds/AshenSpire`. The main checkout `C:\repos\AshenSpire` is read-only.
  Work in a git worktree cut from `origin/dev`; check `git rev-parse --show-toplevel` before any edit.
- Branch as `feature/mg-<story-id>-<short-slug>` (example: `feature/mg-f0-1-guard-scope`).
  Use `chore/` for docs-only and guard-only work.
- Node ≥ 22.14. No new npm dependencies unless the prompt says so.

## Before you change anything

1. Read `CLAUDE.md` (worktrees, model routing, merge pipeline), `CODE-STYLE.md` in full, and
   CONTRIBUTING.md *A pull request is not done until it is merged and promoted*.
2. Run `git status`. If there are changes you did not make, stop and report them. Do not touch them.
3. Read `docs/ai/session-continuations/mg/NOW.md` if it exists.

## How to write code

- Follow `CODE-STYLE.md`: 4-space indent, Allman braces, every block braced, one statement per line,
  one argument per line for calls with 2+ arguments, trailing commas, ≤ 100 characters per line.
- A function reads top to bottom as sections separated by blank lines.
- Extract a helper only when the code is reused, or the function passes about 40 lines.
- Every exported function and helper gets a JSDoc block: summary line, `@param`, `@returns`.
- Comments say *why*, only when needed. No history, dates or issue numbers.
- No literal tunables in code. Numbers, ids, text and paths go in JSON config.
- Rule cases go in JSON tables, not `switch` or `if / else if` chains.
- Rules return new state; they never mutate their input.
- New files go in `tools/code-quality/policy.json` → `enrolled` and `styleEnrolled`.

## Content, values and visible changes

- Change game content or values (cards, classes, balance, mechanic data, wording) through Score Studio
  with the `studio-edit` skill, never by hand-editing JSON. If Studio can't make the change, first add
  the control with the `studio-extend` skill.
- A change someone can see (game UI, Studio, layout) needs sandbox QA before its PR:
  `npm run qa:sandbox -- <acceptance.json> --base origin/dev`, plus screenshots at 1280x800 and
  390x844 (`docs/qa/SANDBOX-QA.md`).

## Switches (once MG-F0.5 is merged)

- New behavior goes behind the switch named in the prompt. The legacy value stays the default in
  `release` and `main`.
- Never remove the old path in the same PR that adds the new one.

## Tests

- Write the test first. Name it `tests/<area>-<thing>.test.mjs` or put it in the module folder.
- Run only what the prompt lists during the session. CI runs the full suite.
- Never weaken an existing test to make it pass. If a test pins exact source text, loosen it to
  check the same property.

## Guards and ratchets

- Run `node tools/separation-guard.mjs --check` before every commit. Until MG-F0.1 lands it already
  fails on `dev`; then check that your change adds no file to its `FAIL` list (compare before and after).
- Ratchets only go down. Never use `--allow-raise`.
- Lower one ratchet by at least 1 in a file you already touched.

## Commits

- One logical unit per commit. Format (CONTRIBUTING *Commits & PRs*): `type(scope): imperative subject`,
  for example `feat(runtime): add the grid collides query`.
- Subject ≤ 72 characters. Body only if the reason is not obvious.
- End commit messages with the attribution lines your session's instructions give, if any.
- Push after each commit.

## Pull requests

- Open a PR into `dev` when the story, or a step the prompt calls "one PR", is green.
- The PR carries its CHANGELOG.md receipt and the regenerated changelog module (CONTRIBUTING).
  Never commit `buildordinal.json` or built HTML.
- Then follow CLAUDE.md: resolve conflicts, get the fast checks green, merge it into `dev` yourself
  with a merge commit, and promote `dev` to `review`.

## Budget and stopping

- At about 80% of your budget, stop at the last green commit.
- Write the rest as the next slice in `NOW.md` (≤ 40 lines; template in `docs/ai/MG-SESSION-PROMPT.md`).
- Never leave a failing test or guard behind.

## Never

- Never `git reset --hard`, `git clean`, `git push --force`, or `git branch -D`.
- Never delete untracked files you did not create.
- Never edit generated files by hand (`src/content/generated/*`, `*.generated.js`, `coverage.json`, `code-index.json`).
- Never merge to `test`, `release` or `main`.
- Never invent a file path. If a path in the prompt does not exist, search for it (`git ls-files | grep <name>`). If you can't find it, stop and report.

## Report (≤ 12 lines)

```
Story: <id>   Slice: <task ids done>
Commits: <sha> <subject> (one per line)
Evidence: <AC id> → <test name / command / hash>
Guards: separation <before→after>, <other ratchet> <before→after>
Cleanup: <what was removed>
Not done: <task ids> → written to NOW.md
Questions: <none | list>
```
