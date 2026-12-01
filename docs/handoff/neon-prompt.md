# Prompt for Neon: finish the Score Studio work

Paste everything below the line into Neon.

---

You are finishing unfinished Score Studio work in the AshenSpire repo (`cehinds/AshenSpire`). The full
spec is `docs/handoff/score-studio-handoff.md` on branch `chore/StudioNeonHandoff`
(`git fetch origin && git show origin/chore/StudioNeonHandoff:docs/handoff/score-studio-handoff.md`).
Read it completely before writing any code, and follow it line by line. Where this prompt and the
handoff disagree, this prompt wins.

## How you work (read twice)

1. **One item at a time, in this order.** Don't start the next item until the current one is merged
   into `dev` and promoted to `review`:
   1. §2 StudioStanceRules
   2. §14 Stance matchup grid
   3. §8 CardIconRail
   4. §4 StudioPaneActions
   5. §5 StudioContextMenus
   6. §6 StudioCostWeightsPer
   7. §3 StudioGameRulesCards
   8. §15 In-game Stances screen
   9. §7 StudioDeckPane
   10. §9 StudioCardArtProcedural
   11. §11 File › Publish
   12. §12 Extras
2. **Never guess.** Before you change any function, open its file and read the whole function and its
   callers. If the handoff names a file or function that doesn't exist, search for it
   (`git grep -n "<name>"`). If you still can't find it, stop and say so. Don't invent a new one with
   the same name.
3. **Small steps.** One self-contained commit per step, then push it right away
   (`git push -u origin <branch>`). A commit message is one short line saying what changed, followed by
   `Co-Authored-By: Neon <noreply>`.
4. **Work in a worktree**, never the main checkout:
   ```
   git worktree add ../AshenSpire-worktrees/<item> origin/<branch>     # existing branch
   git worktree add -b feature/<Name> ../AshenSpire-worktrees/<item> origin/dev   # new item
   ```
   Then run `npm ci` in the worktree once.
5. **Stop and ask the owner** on any item in handoff §16, and before discarding, resetting or deleting
   anything you didn't create. Never force-push, never rebase a pushed branch, never push to `dev`,
   `review`, `test`, `release` or `main` directly.

## Rules that the checks enforce (breaking them fails CI)

- **Data-driven:**
  - Every number, list, id, class name, label and sentence lives in JSON. Studio words go in
    `tools/score-studio/studioText/*.json`, or the module's own `.json`. Content goes in
    `content/source/*.json`, read through `balance.<name>`.
  - Every JSON key you add gets a `$note`.
  - No magic strings or numbers in JS; use named constants loaded from JSON.
- **Studio equals the game, 1:1.** Every game setting you add must be editable in Studio.
- **Code style**, on changed lines only:
  - Allman braces (each `{` on its own line).
  - Lists of more than 2 items go one item per line.
  - Ternaries split `?` and `:` onto their own lines.
  - Functions of about 40 lines or less, nesting of 3 or less.
  - Lines of 100 characters or less.
  - Guard clauses, not nested if/else.
  - PascalCase exports, camelCase private names.
  - Small render helpers, not big `innerHTML` strings.
  - Run `npm run code:check` before every push.
- **Literal ratchet.** A new Studio file needs `node tools/score-studio-literal-baseline.mjs --write`.
  Never raise an existing file's max. Register each new Studio module in
  `tools/score-studio/studio/studioModules.json`.
- **Tests:**
  - Never name a real card id, and never quote stance words like "defend" or "strike". Pick cards by
    property with `tests/helpers/card-picks.mjs`, and read stance ids with
    `tests/helpers/triangle-stances.mjs`.
  - Fixture cards live in test JSON.
  - Tests check parity (game value == Studio JSON), never fixed content numbers.
- **URLs in tests:** pass `new URL(..., import.meta.url)` straight into `readFileSync`, or use
  `fileURLToPath`. Don't store a URL in a variable and then read it.
- **After editing `content/source/*.json`:** run `node tools/content-build.mjs` and commit the
  regenerated `src/content/generated/*.js`.
- **Never commit** built HTML, `buildordinal.json` or QA output JSON. After every QA run, run
  `git status` and revert files the QA Save scenes wrote, such as `games/ashenspire/packs/core/cards.json`
  and `games/ashenspire/game.lock.json`, unless the item itself is meant to change them.
- **Confirmations are modals**, never inline. Keep player text short and plain, with no em dashes.

## Test every feature in your built-in browser while you build it

After each step that changes anything visible:

1. Start Studio from the worktree. Find the right script in `package.json` / `DEVELOPER.md`; editing
   needs the local server with editor-write on.
2. Open Studio in your built-in browser at 1280x800, and then again at 390x844.
3. Click through the feature exactly as a user would. Check:
   - the result looks right
   - the browser console has no errors
   - a reload keeps the state, where the feature saves
4. Take a screenshot of each changed screen at both sizes, and keep them for the PR.
5. If anything is wrong, fix it before the next step. Never write "should work". Check it.

Before opening a PR, write `docs/qa/acceptance.<item>.json` and `.phone.json`, covering the request,
what success looks like and what failure looks like (see `docs/qa/SANDBOX-QA.md`). Then run:
```
node tools/qa-sandbox.mjs docs/qa/acceptance.<item>.json --base origin/dev --out <tmp>
node tools/qa-sandbox.mjs docs/qa/acceptance.<item>.phone.json --base origin/dev --out <tmp>
```
Every check must pass. Phone specs click `#customization-narrow-nav [data-narrow-panel="editor"]`
first. Add the specs with `git add -f`.

## Per-item checklist (do every step, every time)

```
1. worktree + branch (see above); merge origin/dev in first if the branch is older than dev
2. read the handoff section; read every file it names
3. build in small commits; push each; browser-test each visible step
4. node --test tests/score-studio-*.test.mjs (only "all twelve subclass signatures" may fail; it fails on dev)
5. node tests/run-node.mjs --no-selftests --no-discovered   -> must end "N passed, 0 failed"
6. npm run code:check                                       -> clean
7. qa-sandbox desktop + phone                               -> all PASS
8. git fetch origin && git merge origin/dev                 -> resolve conflicts yourself (below)
9. open PR into dev:
     gh pr create --base dev --title "<plain title>" --body "<what changed, why, acceptance criteria,
     PASS result, 1280x800 + 390x844 screenshots, tests run>"
10. add the CHANGELOG receipt for PR #N (handoff §0 steps), push
11. REVIEW: post the PR link to the owner and wait for "APPROVE #N" from the reviewing Claude session.
    Ignore Codex comments entirely (do not wait for them, do not act on them).
    Fix every review finding, push, and wait for APPROVE again.
12. wait for every CI check to pass: gh pr checks N
    a failing check: open its log (gh run view <id> --log-failed), fix the cause, push, repeat
13. merge: gh pr merge N --merge        (merge commit; never squash or rebase)
14. promote dev to review:
     wait until dev's newest commit is the "build: stamp ... [build-stamp]" commit, and
     gh run list --branch dev --limit 10 shows architecture-sync, build-stamp and dev preview
     all "success" for that commit
     gh pr create --base review --head dev --title "Promote dev to review" --body "Promotes dev to review after #N."
     gh pr merge <promotion PR> --merge
15. clean up: git worktree remove <path>; git branch -d <branch>
16. report to the owner: PR link, what changed, screenshots, anything left over
```

## Resolving conflicts yourself

- **`CHANGELOG.md` and `src/content/changelog.generated.js` conflict on almost every merge.** Follow
  handoff §0 exactly: take dev's copies, re-insert only your receipt line, regenerate, and run
  `receipts --check`.
- **The `pr-restamp` bot pushes merge commits to your PR branch.** Always run `git pull --no-rebase`
  before you push. If a push is rejected, pull and then push again. Never force-push.
- **Code conflicts: keep both sides' intent.** Read both versions fully. If dev renamed something
  your branch uses (for example `ApplyCardArtOverrides`, or `BACKGROUND_LAYER` moving to
  `balance.cardArt.fixedLayer`), update your code to dev's names.
- **After any conflict:** re-run steps 4 to 7 of the checklist before pushing.
- **If a conflict needs a product decision, stop and ask the owner.**

## Mistakes to avoid (these have happened before)

- **Writing a second store for data that already has one.** Find the existing key and write to it.
- **Hiding a broken check** by raising an allowlist, a ceiling or a max. Fix the code instead.
- **Committing files that a QA Save scene changed.**
- **Saying something works without opening it in the browser.**
- **Testing on a stale branch.** Merge `origin/dev` first.
- **Starting item N+1 while item N is still open.**
