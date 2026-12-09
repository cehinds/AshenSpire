# MG-F11.3 Studio redundancy pass

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Shared modules: `dialogKit` (exists), `contextMenu`, `tileList`, `selectionModel`, `undoableForm`.
- AC2 Every per-tab copy is replaced; net line reduction is recorded in the PR.
- AC3 The literal ratchet does not rise.

Model: Sonnet survey, Haiku replacements. Sessions: 4–6. Switch: none (behavior unchanged).

### Steps

1. `npx jscpd tools/score-studio --min-lines 8 --reporters json` (or the repo's own duplicate finder, if
   `tools/code-quality` has one). Rank clusters by lines × copies. Write the top 10 to the PR.
2. For each cluster, extract one shared piece (follow `docs/ai/CLEAN-CODE-PROMPT.md` §1):
   `contextMenu`, `tileList`, `selectionModel`, `undoableForm`; `dialogKit` already exists, so extend it.
3. Replace copies one cluster per PR. Prove no change with `npm run text-dump` (before/after diff
   empty) and the Studio workflow tests.
4. Record the net line change per PR.

### Acceptance

```
npm run test:studio:workflows
npm run text-dump   (diff vs. before = empty)
```
