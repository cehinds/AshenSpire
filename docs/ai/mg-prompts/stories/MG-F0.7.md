# MG-F0.7 Session tooling

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `node tools/mg-next.mjs` prints one ready slice with its AC, switch, files (with line ranges) and test commands in ≤ 60 lines.
- AC2 `node tools/mg-done.mjs <slice> --evidence <text>` updates `mg-queue.json`, refuses to run if `NOW.md` wasn't rewritten, and only ever lowers ratchet baselines.
- AC3 `node tools/mg-clean.mjs` lists the cleanup classes; `--apply` deletes only session scratch and merged clean worktrees and branches; unknown untracked files are never deleted.
- AC4 Every 5th session `mg-next` returns a maintenance session instead of a feature slice.
- AC5 `NOW.md` stays ≤ 40 lines (checked by `mg-done`).
- AC6 Tests cover each tool, including the never-delete rule for untracked files.

Model: Sonnet (Haiku can do tasks .1 and .5). Sessions: 3–4. Switch: none.

### Goal

Three small CLI tools so every later session starts cheap, cleans up and hands off:
`mg-next`, `mg-done`, `mg-clean`. Plus the queue file and the `NOW.md` template.

### Read first

- `docs/architecture/epic-mg.json` (the backlog; stories with `tasks`, `depends_on`, `size`, `lane`)
- `docs/ai/MG-SESSION-PROMPT.md` (the session loop and `NOW.md` template)
- `tools/separation-guard.mjs` (top 60 lines only: copy its CLI pattern `--check` / `--write`)
- `CLAUDE.md` lines about worktree cleanup (search for `git worktree prune`)

### Design (decided)

```
tools/mg/
    mgConfig.json        paths, maintenanceEvery, scratch globs, handoff max lines
    mgQueue.js           read/write docs/architecture/mg-queue.json
    mgNext.js            pick the next slice
    mgDone.js            mark a slice done
    mgClean.js           list and apply cleanup
tools/mg-next.mjs        CLI wrapper → mgNext
tools/mg-done.mjs        CLI wrapper → mgDone
tools/mg-clean.mjs       CLI wrapper → mgClean
tests/mg-tools.test.mjs
```

`mgConfig.json`:

```json
{
    "queuePath": "docs/architecture/mg-queue.json",
    "epicPath": "docs/architecture/epic-mg.json",
    "handoffPath": "docs/ai/session-continuations/mg/NOW.md",
    "handoffMaxLines": 40,
    "maintenanceEvery": 5,
    "scratch": [
        { "glob": "tmp/**", "maxAgeDays": 0 },
        { "glob": ".studio-temp/*.draft.json", "maxAgeDays": 7 },
        { "glob": "qa-output/**", "maxAgeDays": 3 }
    ]
}
```

Queue slice shape: `{ id, story, status: ready|doing|done|blocked, commit, evidence, kind: task|cleanup|maintenance }`.

### Steps

1. **mgQueue.js**: `ReadQueue()`, `WriteQueue(queue)`, `SeedQueue(epic)`.
   `SeedQueue` makes one slice per task; status `blocked` if the story has unmet `depends_on`, else `ready`.

2. **mgNext.js**: `PickNextSlice(queue, epic)`.

   ```js
   export function PickNextSlice(queue, epic)
   {
       const sessionNumber = queue.session + 1;
       const isMaintenanceDay = sessionNumber % config.maintenanceEvery === 0;

       if (isMaintenanceDay)
       {
           return buildMaintenanceSlice(queue);
       }

       const unblocked = refreshBlocked(queue, epic);
       const doing = unblocked.find(slice => slice.status === 'doing');

       if (doing)
       {
           return doing;
       }

       // Order: critical path, then cleanup older than 5 sessions, then smallest story.
       const ranked = rankReadySlices(unblocked, epic, sessionNumber);
       return ranked[0];
   }
   ```

   Critical path list goes in `mgConfig.json` → `criticalPath: ["MG-F0.4", "MG-F0.5", "MG-F1.1", ...]`
   (copy from the epic's "Critical path" line).
   Print ≤ 60 lines: slice id, task text, story AC, switch, files to open, test commands.
   Files: grep the task text for backticked paths; list them with `git ls-files` to confirm they exist.

3. **mgDone.js**: `MarkDone(sliceId, evidence, commit)`.
   - Refuse if `NOW.md` was not modified after the last commit time
     (`git log -1 --format=%ct` vs. file mtime).
   - Refuse if `NOW.md` has more lines than `handoffMaxLines`.
   - Set status `done`; increment `queue.session`; unblock stories whose deps are now all done.

4. **mgClean.js**: `ListCleanup()` and `ApplyCleanup()`.
   Classes: `scratch`, `worktrees`, `unknownUntracked`.
   - scratch: match `config.scratch` globs; only files that `git check-ignore` reports as ignored.
   - worktrees: follow the `CLAUDE.md` rule exactly (clean + merged into `origin/dev`; `git branch -d`, never `-D`).
   - unknownUntracked: `git ls-files --others --exclude-standard`. **List only. Never delete.**
   `--apply` acts on `scratch` and `worktrees` only.

5. **CLI wrappers**: parse args, call the module, print, set exit code. No logic in wrappers.

6. **Seed the queue**: `node tools/mg-next.mjs --seed` writes `mg-queue.json` from `epic-mg.json`.

7. **Template**: create `docs/ai/session-continuations/mg/NOW.md` from the template.

### Tests (`tests/mg-tools.test.mjs`)

- Seeding: blocked vs. ready matches `depends_on`.
- Picking: maintenance every 5th session; `doing` slice wins; critical path before others.
- Done: refuses stale `NOW.md`; refuses > 40 lines; unblocks dependents.
- Clean: never returns an untracked, non-ignored file in the apply set (use a temp git repo fixture).

### Acceptance commands

```
node --test tests/mg-tools.test.mjs
node tools/mg-next.mjs --seed
node tools/mg-next.mjs
node tools/mg-clean.mjs
```

### Traps

- Windows paths: use `node:path` and forward-slash globs. Test on the paths `git` prints.
- Don't shell out with string commands. Use `execFile` with argument arrays (like `tools/studio-git.mjs`).
