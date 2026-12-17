# MG daily session prompt

Paste the block below into Claude Code at the start of each session. Change nothing else; the repo state tells the session what to do.

```text
EPIC MG daily session. One slice, then clean up and hand off. Stay inside today's budget.

Work in a git worktree cut from origin/dev (the main checkout C:\repos\AshenSpire is read-only).
Follow CLAUDE.md (model routing, worktrees, merge pipeline), CONTRIBUTING.md and CODE-STYLE.md.

1. ORIENT (≤10% of budget)
   - Read docs/ai/session-continuations/mg/NOW.md.
   - Run: node tools/mg-next.mjs
   - If mg-next doesn't exist yet, the slice is the next undone task of MG-F0.7 in
     docs/architecture/epic-mg.json.
   - Read docs/ai/mg-prompts/_COMMON.md and the story prompt mg-next names
     (docs/ai/mg-prompts/stories/<story>.md). Do only the slice's task from it.
   - Do not re-read the epic unless you are splitting a story.

2. BUILD (~55%)
   - Branch feature/mg-<slice>. Tests first. Smallest change. New code behind its switch,
     with the legacy path as the default.
   - Open only the files mg-next lists, by line range.
   - Haiku for search and test runs, Sonnet for code. Opus only to split a story or review a P0/risky diff.

3. VERIFY (~15%)
   - Run the module tests, the guards and the parity run for this switch (on and off).
   - Commit when green: type(scope): imperative subject (CONTRIBUTING *Commits & PRs*).

4. CLEAN (~10%)
   - Run: node tools/mg-clean.mjs ; then --apply for the safe classes only.
   - Lower one ratchet by at least 1 in a file you already touched.
   - Never delete untracked files you didn't create; list them in NOW.md.
   - Follow the CLAUDE.md worktree/branch cleanup rule.

5. HAND OFF (≤10%)
   - Overwrite NOW.md (≤40 lines) using the template in docs/ai/MG-SESSION-PROMPT.md.
     Do this first: mg-done refuses a NOW.md older than the last commit.
   - Run: node tools/mg-done.mjs <slice> --evidence "<test/command/hash>"
   - Commit and push. When the story or a "one PR" step is green, open the PR into dev with its
     CHANGELOG receipt, merge it on green and promote dev to review (CLAUDE.md).

STOP RULE: at about 80% of budget, stop at the last green commit, go to step 5,
and write the remainder as the next slice. Never leave a red tree.

Every 5th session is maintenance: no features. Delete legacy paths whose switch has held for
one release, collapse cleanup debt, re-baseline, and run the full suite.

Report in ≤10 lines: slice, commit, evidence, ratchet change, cleanup done, next slice.
```

## NOW.md template

```markdown
# MG now

Session: <n> · Date: <yyyy-mm-dd> · Type: slice | maintenance

## Done this session
- Slice: <id> — <one line>
- Commit: <sha> on feature/mg-<slice>
- Evidence: <test / command / hash>
- Ratchet: <name> <before> → <after>

## Next
- Slice: <id> — <one line>
- First step: <one line>
- Switch: <key> = <value>

## Open
- Questions for owner: <none | list>
- Untracked files not mine: <none | paths>
- Cleanup debt queued: <ids>
```
