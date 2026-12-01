# Score Studio handoff — unfinished work (2026-12-01)

Written for a coder picking this up cold. Every item: branch, what the owner asked, what exists, what is
left as numbered pseudo-code steps, how to prove it, and traps. Repo: `C:\repos\AshenSpire`
(never edit the main checkout; use a worktree). Studio lives in `tools/score-studio/`.

## 0. Rules that apply to every item

- Read `CLAUDE.md`, `CODE-STYLE.md`, `DEVELOPER.md`, `CONTRIBUTING.md` first.
- Code style (enforced by `npm run code:check`, which needs `npm ci --prefix tools/code-quality` once):
  - Allman braces; any list of more than 2 items vertical; lines ≤ 100 chars; functions ≤ ~40 lines;
    nesting ≤ 3; comments ≤ 2 lines saying why; exported names PascalCase, private camelCase.
  - No magic values: ids, class names, keys, numbers, words go in JSON (`$note` on each) or named
    constants. Player/UI words go in `tools/score-studio/studioText/*.json`.
  - The literal ratchet: `tests/score-studio-no-literals.test.mjs`. A new Studio file needs
    `node tools/score-studio-literal-baseline.mjs --write`; never raise a max to hide new tunables.
  - Every Studio module must be listed in `tools/score-studio/studio/studioModules.json`.
- Data-driven: rules/numbers/lists live in `content/source/*.json` read through `src/content/balance.js`
  (`balance.<name>`). After editing a `content/source` file run `node tools/content-build.mjs` and commit
  the regenerated `src/content/generated/*.js`.
- Content changes go through Studio (skills `studio-edit`; add missing controls with `studio-extend`).
- Tests must not name real card ids (gate `testsNameNoCards` in run-node). Read cards from
  `games/ashenspire/packs/core/cards.json` at test time and pick by property. Tests check parity
  (game value == Studio JSON), never pin content numbers.
- URL paths in tests: use `fileURLToPath(new URL(...))` or pass `new URL(...)` straight into
  `readFileSync`; never alias a URL into a variable then read it (gate `urlpath-conversions`).
- Checks before a PR:
  1. `node --test tests/score-studio-*.test.mjs` (known failure: "all twelve subclass signatures…",
     fails on dev too).
  2. `node tests/run-node.mjs --no-selftests --no-discovered` must exit 0 (run in background, ~40 min).
  3. `npm run code:check`.
  4. Sandbox QA: `CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe" node tools/qa-sandbox.mjs
     docs/qa/<spec>.json --base origin/dev --out <scratch>` at desktop and a `.phone.json` spec
     (phone specs must first click `#customization-narrow-nav [data-narrow-panel="editor"]`).
     Specs live in `docs/qa/` (gitignored: `git add -f`). Playwright: `npm i --no-save playwright@1.56.1`.
- PR flow: PR into `dev`, add a CHANGELOG receipt line (`node tools/receipts.mjs --check --pr N`,
  `node tools/about-changelog.mjs --write`), never commit `buildordinal.json` or built HTML.
  Codex reviews are ignored; the main session reviews and must reply APPROVE before merge.
  After merging, promote `dev` → `review` once dev's `architecture-sync`, `build-stamp` and
  `dev-preview` runs succeeded on the tip.
- Merging dev into a PR branch: CHANGELOG.md and `src/content/changelog.generated.js` conflict every
  time. Take dev's copies (`git checkout --theirs`), re-insert only this PR's receipt line under the
  newest date heading restamped with `buildordinal.json` `release.ordinal`, then
  `node tools/about-changelog.mjs --write`. Steps:
  ```
  git fetch origin && git merge origin/dev
  git checkout --theirs CHANGELOG.md src/content/changelog.generated.js
  re-insert ONLY this PR's receipt line under the newest "## <date>" heading:
      - **<short player-facing title>** ([#N](https://github.com/cehinds/AshenSpire/pull/N), `<release>.<ordinal>`). <one sentence>.
      release/ordinal come from buildordinal.json on this branch
  node tools/about-changelog.mjs --write
  node tools/receipts.mjs --check --pr N        # must print OK
  grep -c '^<<<<<<<' CHANGELOG.md               # must print 0
  git add CHANGELOG.md src/content/changelog.generated.js && git commit --no-edit
  ```
- The `pr-restamp` bot pushes merge commits to PR branches; `git fetch` and merge before pushing.
- Never use computer-use/screen control. Verify in the built-in browser pane or Playwright.

## 1. Merge order (branches depend on each other)

```
feature/StudioStanceRules ──► feature/StudioGameRulesCards (contains StanceRules)
feature/StudioPaneActions ──► feature/StudioContextMenus
                          └─► feature/StudioCostWeightsPer
feature/StudioDeckPane, feature/CardIconRail, feature/StudioCardArtProcedural: independent of the above
```

Merge a parent first, then merge `origin/dev` into each child before its PR.

---

## 2. feature/StudioStanceRules — READY FOR PR (head 6bd95b3b2f)

**Ask:** stances become tags; a Customize › Game rules view hosts the Game content editor and works without
`npm run play`; a Stance rules section (toggle list, edit modal, select all/none, multi-select delete,
duplicate, save to template, copy weights modal); searching "counter" shows only counter entries; counter
stacks addable to any card; `triangle.reads` and `triangle.predictionStances` keys for the triangle session.

**Done (all reviewed, findings fixed):**
- Search ranks name/id matches (`studio/addFeatureSearch.js/.json`).
- Counter stacks on any card via `gainCounterStacks`.
- Approved stance list at `modules.stances.settings.triangle.stances`; engine keys derived by
  `StanceListEngineKeys` in `src/model/stanceList.js`; fields in `engine/modules/stances/fields.json`.
- Game rules view (`studio/gameRulesHost.js`, `contentEditor/offlineContentApi.js`), drafts stored in
  `state.gameContent` with `gameContentBases` (disk text the draft was taken from).
- Conflict dialog (`contentEditor/conflictDialog.js`): Keep mine (loops on repeat conflict) / Use the
  game's / Cancel (keepsDraft).
- Core `reads` and `predictionStances` set in `games/ashenspire/bundles/core/bundle.json`.
- run-node exit 0; QA 14/0 desktop and phone.

**Left:**
1. `git fetch origin && git merge origin/dev` in the worktree; resolve CHANGELOG as in §0.
2. Run the §0 checks.
3. Open PR into dev (title "Score Studio: stances as tags, Stance rules, Game rules view"); body lists the
   features above, QA result, screenshots from `C:\Users\const\AppData\Local\Temp\qa-stance\`.
4. Receipt line, push, ask the main session to review, merge on APPROVE, promote.
5. Tell session `local_91cac6a3-7cc5-47b1-b827-1a60db388c34` (triangle stances) the PR number: its
   hidden-intents PR reads these keys.

**Traps:** commit e7659836db has no Co-Authored-By trailer (leave it; no force-push). Three unit failures
exist; two also fail on dev ("criteria field set", "formula-priced live copy").

---

## 3. feature/StudioGameRulesCards — IN PROGRESS (head e070ff4189, contains StanceRules)

**Ask:** Game rules layout cleanup; card types and rarities as config with editable sections; the card face
footer comes from Card Type, not tags (Attack + smash tag must print ATTACK with the hammer); File Save /
Export carry Game rules edits; Active features: edit a tag's weight in place, picker lists every tag,
any feature on any card (warn instead of block), quick chips ordered by recent use; custom composite tags.

**Done:**
- (a) Layout: one toolbar line, ⋮ overflow when narrow, compact file select, impact box closed, search in
  the toolbar, resizable file list with width saved in the project draft.
- (b) `content/source/balanceCardTypes.json` + `balanceRarities.json` (`balance.cardTypes`,
  `balance.rarities`); `CARD_RARITIES` derived; card stores `def.cardType`; footer from the type's
  `faceLabel` in `combatCardType` (`src/model/playingCard.js`); test proves all 109 core footers unchanged.
- (c) Save / Export to game write drafted Game rules files via the server with the draft base; without the
  server, download `game-rules-files.json`. Test `tests/studio-game-content-export.test.mjs`.
- (d) partial (WIP commit e070ff4189): tag chip click edits weight in place; picker lists every registered
  tag with ✓ for ones on the card; quick chips most-recent first.

**Left (pseudo-code):**
1. Finish (d) verification:
   ```
   run the three new QA scenes (tag-weight edit, check-marked picker, recent chips) at both sizes
   add a unit test for in-place tag weight:
       load a card with tag T; click chip; set 3; Apply
       assert Weights draft row T == 3 and the card's CP recomputed
   fix: in-place edit must stage like other weight edits even when other edits are staged
       (today it applies immediately only when nothing else is staged — make it always stage + Apply)
   ```
2. Picker "every effect":
   ```
   source the effect list from the engine's effect registry (registries.effects or the op table the
   scorer reads), not the fixed featureDefaults list
   for each op: label from studioText or registry name; default amount from featureDefaults or 1
   ```
3. No gating + warning chips:
   ```
   remove class/type/stance filters from the Add feature picker
   write engineBlocks(def, feature) -> reason|null:
       audit: try each op/keyword/status on a sample card through the game's resolve path
       (resolveCard + the combat play function); a throw or no-op = blocked, record reason
   put the audit table in JSON (studio/featureBlocks.json) with $note per entry
   on each Active features row: if engineBlocks -> show chip (studioText warning) with the reason
   list the blocked cases in the PR body
   ```
4. Raw-control audit: replace any remaining raw `<input type=checkbox>`/`<select>` in the Game rules
   editor with Studio classes (`s-btn`, `studio-toggle`, styled selects).
5. (e) Custom composite tags:
   ```
   config: content/source/balanceCustomTags.json
       { "$note": ..., "tags": [ { id, name, icon, members: [tagIds], effects: [effect objects] } ] }
   engine: src/model/customTags.js ExpandCustomTags(def, config):
       for each tag id on def that is a custom tag: add its members to def.tags, append its effects
       call it once where cards are resolved (resolveCard) so game and Studio see the same card
   Studio: Game rules section "Custom tags" (list, add, edit modal with member chips + effect editor
       reused from Active features, delete with confirm modal)
   picker + quick chips list custom tags like any tag
   tests: expansion parity (card with custom tag == card with members+effects), CP and card text update
   QA: make "Sweep Smash" = sweep + smash + Deal 3 damage, add to a card, run a fight
   ```
6. After StanceRules merges: merge dev in, §0 checks, PR, review, merge, promote.

**Traps:** existing smash-tagged cards keep the old footer until Card Type is re-picked (no migration;
owner may want one — ask the main session). Context menus' "Edit list…" should open these new Card types /
Rarity sections once both are merged.

---

## 4. feature/StudioPaneActions — NEARLY READY (head 29121c4e55)

**Ask:** editor pane action strip (Save, Duplicate, Delete modal, Add to deck ▾, Remove from deck ▾, Save
as template, Load from template ▾, ⋮); Undock as an icon; Weights toolbar under Customize with search 60% /
groups 30% on one line; add/remove unused weights; weight rows in fixed columns with column titles once on
the group line; undocked header "Edit <name> ✎ … [dock][×]" (Rename → pencil, Rebalance power → ⋮);
card Save becomes a split [Save ▾] with Save, Save as…, Save to deck ▸, Save as template, Revert to saved,
Export/Copy card JSON, Publish (disabled).

**Done:** everything above except the items below; review blockers (engine-read weights not removable via
`engineReads`/`engineGroups`/`engineTagFields` in `studio/weightUsage.json`; new tags start at 0 and stay
listed) fixed and re-checked; header icons QA 34/0 both sizes.

**Left:**
1. **Inspect the uncommitted files in the worktree `C:\repos\AshenSpire-worktrees\studio-pane-actions-478`:**
   `games/ashenspire/build.summary.json`, `games/ashenspire/game.lock.json`,
   `games/ashenspire/packs/core/cards.json`, `src/content/generated/combatPower.js`,
   `src/content/generated/gameProfiles.js`, untracked `content/source/studio/`.
   ```
   git diff --stat; git diff games/ashenspire/packs/core/cards.json | head
   if they are QA "Save" side effects (a test card written into the pack): do NOT commit;
       ask the owner/main session before discarding (rule: never discard without explicit approval)
   then fix the QA spec so Save scenes run against a temp copy / editor-write sandbox, not the real pack
   ```
2. Save ▾ verification: the "save as makes a new card" scene timed out on a click (probably the Save as
   modal's primary button). Open the modal in the browser, get the real selector, fix the spec or the
   button (it may be covered or not yet enabled), rerun both specs to 44/0.
3. Decide Save all / Compare with saved: Save all duplicates Save (which already writes every edited card)
   → drop it; Compare with saved needs a per-card Changes view → either build
   `CompareWithSaved(cardId)` that opens the existing Changes view filtered to that card id, or leave the
   item out. Note the choice in the PR.
4. Per column for SP/MP/ACTION is a disabled "1" stub here; StudioCostWeightsPer makes it real (§6).
5. §0 checks (run-node was not rerun after the header + Save ▾ commits), PR, review, merge, promote.

---

## 5. feature/StudioContextMenus — NEEDS REVIEW FIXES (head a39a8eafd8, cut from PaneActions)

**Ask:** right-click (long-press on touch) on every configurable field: Edit weight in place, Edit list…
modal, Generate settings…, Reset to default, Open in Weights / Game rules; gallery tiles show a vertical
column of equal-width Edit / Duplicate / Delete on hover and a full right-click menu.

**Done:** kit `studio/kit/contextMenu.js/.json/.css` + `contextMenuRegistry.js`; registry
`studio/contextMenuTargets.json`; field menus, weight popover, list dialog, reset; tile hover
(`studio/cardTileHover.*`) and tile menu reusing `RunPaneAction`; old Edit pill hidden by CSS.
QA 29/0 desktop, 19/0 phone; run-node 0.

**Left (review findings):**
1. `studio/kit/contextMenu.js:203` and `:230-236`: after a long-press, every click is swallowed for
   700 ms, and a lift after 700 ms is not swallowed.
   ```
   on long-press open: set swallowNextClick = true
   capture click: if swallowNextClick and !menu.contains(event.target): preventDefault; stopPropagation
                  swallowNextClick = false   (always reset on the first click)
   remove the 700 ms timer
   ```
2. Android fires a native `contextmenu` during long-press, opening twice.
   ```
   when the long-press timer opens the menu, set openedByPress = true
   #onContextMenu: if openedByPress -> preventDefault and return; reset openedByPress on pointerup
   ```
3. `contextMenuTargets.json:19` and `:108`: name and text selectors match `#edit-name` / `#edit-text`
   themselves → users lose cut/copy/paste/spellcheck (and on phones there is no Shift).
   ```
   exclude input and textarea elements from the target match (match the label/row, not the field),
   or open the Studio menu only from the field's label and badge
   ```
4. Raw strings → named constants: `'pointerenter'` (contextMenu.js:414, :429) into contextMenu.json
   events; `'role'`, `'aria-label'` (fieldWeightPopover.js:95, :127); `'input'`
   (fieldMenuNavigation.js:32); `'button'`, `'div'`, `'aria-label'` and text key
   `'contextMenu.hover.group'` (cardTileHover.js:75) into its Text table.
5. Edit list… is read-only. After GameRulesCards merges, make it open the Card types / Rarity rules
   sections (for Class/School/Target keep "Open in Game rules").
6. Merge PaneActions first, then merge dev here, §0 checks, PR, review, merge.

---

## 6. feature/StudioCostWeightsPer — IN PROGRESS (head d858649eb9, cut from PaneActions)

**Ask:** SP/MP/ACTION weights get a real configurable "per" (points per N); ACTION can be turned on/off,
OFF by default, from Game rules › Costs (not on the Weights row); any weight row can carry `enabled`.
No card uses ACTION, so turning it off changes no CP.

**Done:** scorer (`src/model/combatPower.js` `ActiveWeight`): cost = weight × units / per, unrounded,
total rounded half away from zero; `enabled:false` scores 0; all 112 core cards byte-identical
(test `tests/scoring-cost-per.test.mjs`). Costs section `contentEditor/sections/costRules.json`.
WIP: hidden off rows, read-only Per cell, `studio/costRulesSync.js` syncing on scoring.json save.

**Left:**
1. Set defaults through Studio (studio-edit): `content/source/scoring.json` `costs.action.enabled=false`
   (and `per:1` explicit if wanted); run content-build; prove 0 CP change.
2. Render the "Turned off in Game rules › Costs: {names}" line in `weightsPanel.js` (text exists in
   `studioText/weightsTab.json`) with a link calling `ShowContentSection(panel, 'costRules')`
   (exported from `contentEditor.js`, unused yet).
3. Check in a browser: Costs section toggles; ACTION row hidden in Weights when off, shown when on;
   Per cell read-only with hover "Set in Game rules › Costs".
4. Wrap the >100-char line in `weightRowHtml.js`; `npm run code:check`; literal baseline; studioModules.
5. QA spec `docs/qa/acceptance.studio-cost-weights.json` + `.phone.json`: SP per 2 changes a card's CP as
   expected; ACTION row hidden while off; turning it on shows it.
6. Rename "Game content" wording once GameRulesCards (which renames the view) has merged.
7. Merge order: after PaneActions.

---

## 7. feature/StudioDeckPane — IN PROGRESS (head 35a61ead6f)

**Ask:** Customize › Decks works like gallery + Properties: decks as tiles; click opens the deck list;
vertical ⋮ menu (open, rename, duplicate, delete, assign class, assign to list, set active, test, export);
drag tiles to reorder; drag one or many selected gallery cards into a deck; checkbox rows with a bar
(remove, duplicate, move/copy to deck, cost −1/+1, auto-rename, set rarity); per-card "where it appears";
deck rules (max copies, rarity limits, size, classes) as warnings; stats, sort/group, search.

**Done:** tiles with cost curve/active badge/warning count, ⋮ menu (labels: Set class, Add all cards to
deck ▸, Delete deck…, Export deck), reorder by drag/Alt+arrows, selection bar via the Studio history,
`deck.copies` map for duplicates, rules section + chips, stats strip, sort/group. 18 unit tests.
`tools/qa-sandbox.mjs` gained a `reload <selector>` action.

**Left:**
1. Bug: multi-select drag adds 1 card, not 3.
   ```
   in the gallery dragstart handler: if the dragged tile's id is in state.selectedCardIds and
   selection mode is on, put ALL selected ids in dataTransfer (JSON list), else just the one
   deck drop handler: parse the list, add each, toast "Added N cards", one history step
   test: select 3, drag one of them, expect 3 added
   ```
2. "Where it appears": no Studio path exists. Owner decision needed (ask the main session):
   starterDeck.json is an explicit list (could be wired via studio-extend); rewards/shops are rule-based
   (skip); cardPools.json is per weapon-slot tag.
3. Write QA specs `docs/qa/acceptance.studio-deck-pane.json` + `.phone.json`: drag onto tile adds; multi
   drag adds 3; ⋮ Duplicate; reorder persists after `reload`; select 2 rows → Cost +1; rule chip shows.
4. Browser-check reorder drag, Export download, Alt+arrow focus; run-node; PR, review, merge.

---

## 8. feature/CardIconRail — NEARLY READY (head 5f1ba92328)

**Ask:** each card icon shows once, ordered type (physical > magical) → stance → status; everything
configurable in Studio from JSON (placement, max, size, colors, outlines, per-icon overrides, tag→icon,
priority order, templates with save/load).

**Done:** config `content/source/balanceCardIconRail.json` (`balance.cardIconRail`) with templates;
`src/model/cardIconRailConfig.js`, `src/ui/components/cardIconRail.js`, glyph library
`cardIconGlyphs.js`; Studio "Card icons" view; shipped-cards test (default = old list deduped + ordered).
QA 33/0 both sizes.

**Left:** fix the three run-node failures:
1. `tests/card-icons-studio-model.test.mjs:30` URL alias → pass `new URL(...)` straight into readFileSync.
2. textKeysResolve flags `cardTagSymbols.js` "dynamic matches nothing" → make the dynamic text key
   prefix match an existing studioText/game text group or list the keys explicitly.
3. `content-build --check` "1 generated file out of date" → run `node tools/content-build.mjs`, commit
   the regenerated file.
4. Rerun run-node to exit 0, merge dev, PR, review, merge.

**Traps:** config was authored by hand (no Studio control existed); Advanced-settings overrides don't
reach the rail; icons without a glyph merge into the generic Skill mark (one test assertion changed).

---

## 9. feature/StudioCardArtProcedural — PARKED WIP (head a72b832fed)

**Ask (from review of merged #3222):** cards drawn from procedural modifier sprites (e.g. a buff card with
`modifier-buff-*-chevrons/-aura/-object` and `element-cue`) show only a Background row in Art layers, so
Change art can't touch their main object.

**Done:** one WIP commit: rows for the card's real procedural sprite ids; renderer honours overrides for
them; tests. Cut before the #3222 review fixes.

**Left:**
```
git merge origin/dev   (expect conflicts in tools/score-studio/studio/cardArtRows.js and
                        src/ui/cardArtOverrides.js; dev renamed exports to ApplyCardArtOverrides /
                        ApplyCompositionOverrides and reads BACKGROUND_LAYER from
                        balance.cardArt.fixedLayer)
rows = composition layers (balance.cardArt.layers) + the card's procedural sprite ids
each procedural row: label from sprite id via studioText map, asset kind from the sprite's kind,
    hide allowed only if config says canHide (unknown layers are NOT hideable since #3222)
renderer: applyOverrides by sprite id for procedural recipes too
tests: modifier-layer card lists its sprite rows; swap/hide changes the rendered sprites;
       shipped-art-unchanged test still passes
```

---

## 10. fix/StudioUpgradePriceCodex — DELETE (head b9b7759b9a)

Its two commits are already in merged #3221. Nothing to do; delete the remote branch when convenient
(owner-approved cleanup only).

---

## 11. File › Publish to dev/test — NOT STARTED

**Ask:** publish what Studio saved as a pull request; dev = `chore/*` PR into dev; test via the normal
promotion, shown in a modal. Acceptance: change a mechanic, Save, Publish → dev, and see it live in a dev
fight.

**Design (pseudo-code):**
```
server (tools/serve.mjs, editor-write only, localhost only):
  POST /studio/publish { target: "dev", title }
    files = git status --porcelain limited to Studio save targets
            (content/source/**, games/ashenspire/packs/**, games/ashenspire/bundles/**,
             engine/modules/**, src/content/generated/** regenerated by content-build)
    refuse if any other path is dirty (list them)
    branch = chore/StudioPublish-<yyyymmdd-hhmm>
    git switch -c branch; git add files; git commit -m title; git push -u origin branch
    gh pr create --base dev --title title --body <file list + Studio version>
    return { pr: url }
Studio:
  File › Publish… modal: shows the changed files grouped by kind, a title field, target dev
  after publish: shows the PR link and "Promotion to test happens through review"
  Save ▾ "Publish…" item (already present, disabled) runs this command
config: publish block in studio/menuCommands.json + a publish.json for paths/prefix with $note
tests: path filter, refusal on unrelated dirty files, command builder (no shell, spawn args)
```
**Traps:** must run git/gh with spawn args (no shell); never push to dev directly; the receipt and
review rules still apply to the created PR.

---

## 12. Approved extras — NOT STARTED

Project: Open recent (File submenu from projects list by `savedAt`), Rename/Delete project (modal; delete
confirms), Revert project (reload saved snapshot, confirm), Changes vs game (diff project snapshot vs game
files using the existing Changes view). Deck: Rename/Delete deck, Import/Export deck (JSON), Deck stats,
Test deck in the Deck menu. Most deck items now exist on StudioDeckPane — reuse its `deckActions.js`.
Projects code: `tools/score-studio/projects/` (`projectSession.js`, `projectPage.js`, `projectStore`).

## 13. Other notes

- Merged today: #3213 (project save/reload), #3219 (desktop menu, title version, update modal with
  verified installer, Advanced settings; Windows app needs one reinstall), #3220, #3221, #3222;
  dev promoted to review in #3224.
- Pre-existing failures on dev: "all twelve subclass signatures…", `tests/card-art-builder.test.mjs`
  native Core recipe, content-editor-save-steps (Ward migration drift).
- Owner preferences: questions and bare screenshots are fix requests; his labels are suggestions (pick
  the clearest names); confirms are modals; dense one-line rows; game text short and plain.

---

## 14. Stance matchup grid — NOT STARTED (lands on feature/StudioStanceRules or a child of it)

**Ask:** decide which stance beats which (0 or more), the winner's bonus (type, amount, status or stacks)
and an optional loser penalty, edited as a real grid, published to the game, playable.

**Today:** #3208 stores flat maps in the stances module, keyed `"winner>loser"`: Beats (list per stance),
Winner bonus type/amount/status, Loser penalty type/amount/status. Studio edits them as rows with typed
pair keys. The engine is generic (`TriangleOutcome` / `TriangleActionEffect`), so this is Studio-only work.

**Pseudo-code:**
```
add a form-kit control "matchupGrid" (tools/score-studio/contentEditor/formKit/):
  rows = stances from modules.stances.settings.triangle.stances (enabled only), cols = same list
  cell (row R, col C), R != C:
      beats checkbox            -> R in beats[C]? (read the real key shape from the bundle first)
      when checked: bonus type select (options from fields.json), amount number, status/stacks select
      loser penalty: type/amount/status, collapsed under a "Loser" toggle
  diagonal cells disabled
  writes exactly the existing keys ("winner>loser" maps); never invent a second store
  declare the control in engine/modules/stances/fields.json (control: "matchupGrid") so the
      in-game screen (§15) can render the same thing
on uncheck: delete that pair's keys from the DRAFT; because bundle settings deep-merge, write an
      explicit neutral entry (amount 0 / multiplier 1) when the pair exists in the base bundle
tests: grid -> keys round-trip; unchecking a base pair yields a neutral outcome in TriangleOutcome
QA: set "smash beats defend-role stance" via the grid, Save, Publish dev (or run locally), play a
      fight and see the bonus apply
```
**Traps:** deep-merge (base rows can't be deleted, only neutralised); a half-filled cell is neutral;
stance names come from config, never literals in tests (use `tests/helpers/triangle-stances.mjs`).

---

## 15. In-game Customize › Game rules › Stances — NOT STARTED (blocked by §2 merging)

**Ask:** the same stance settings as Studio, in the game under Customize › Game rules › Stances,
"consistent everywhere".

**Pseudo-code:**
```
new screen module src/ui/screens/customizeStances.js (find the existing Customize › Game rules screen
    and add a "Stances" entry the same way its other entries are listed — read that file first)
load engine/modules/stances/fields.json -> { fields: [...], stanceEntry: {...} }
for each field: render the control named by field.control (toggle/select/number/list/matchupGrid)
    with field.label / field.hint (no words in JS)
value source: the new-game author's modules.stances, falling back to the bundle defaults
on change: write to the new-game author's modules.stances exactly like
    src/ui/.../gameProfileSelector.js writes modules.progression (find it; copy its write path)
validate before save with StanceRulesProblems (src/model/stanceList.js); show problems inline,
    block Save while any exist; confirmation is a modal
never change a run in progress: only new games read these settings
tests: every field in fields.json renders; a change lands in the author's modules.stances; a run
    started before the change keeps its old rules
QA: open Customize › Game rules › Stances at 1280x800 and 390x844, change one beats cell, start a
    new game, see the change in a fight
```
**Traps:** author settings deep-merge over the bundle, arrays replace; tests must not name card ids or
quote stance words (use `tests/helpers/card-picks.mjs`, `tests/helpers/triangle-stances.mjs`).

---

## 16. Decisions that need the owner (STOP and ask; do not guess)

- §4.1 the uncommitted files in `studio-pane-actions-478`: keep or discard.
- §3 trap: migrate existing smash-tagged cards to the Smash Card Type, or leave until re-picked.
- §7.2 "Where it appears": wire starterDeck.json only, or skip.
