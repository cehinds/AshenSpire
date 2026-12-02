# Score Studio workbench continuation

## Stopped by the user — 2026-12-02

The user explicitly said: "alright stop all work. push what you have to origin".
All workers were interrupted. This is an unfinished checkpoint, not merge approval.
Do not resume implementation without a new user instruction. Keep the branch and worktree;
cleanup is authorized only after completed work is merged and no unsaved work remains.

The stop checkpoint includes unverified in-progress changes for Rules pane activity,
canonical Revert, clearer field labels/layout, and the trigger-to-card/runtime bridge.
These files were interrupted mid-work. Do not infer acceptance from earlier tests.
The running local preview server is on port 4898; its schemas/catalog functions are cached
at startup. Restart it before checking the new trigger profile bridge after resuming.

Latest completed checkpoints include `e39e309dd9` (live shared-rule stack refresh),
`90fd4091be` (searchable picker lifecycle), `2cebe276d9` (structured Core settings),
`a1edfaf8d8` / `8669dee51c` (responsive shell/rules picker), and `ea49e5a6db`
(compact trigger rows and typed, list-scoped drag payloads).

Observed GUI results after the prior audit update:

- Component contextual Save persisted a temporary Runesilver name across reload.
  The original name was restored through Studio and saved; canonical/generated diffs
  were clean. Save As created `arcane-copy` / `Runesilver copy`; Cancel discarded it.
- Shared-rule selectors work after the detached-widget fix. A temporary Ward rule
  matched 4/119 cards, saved, and appeared after reload. Its local 25-degree transform
  worked. Undo, rule deletion and Save restored canonical/generated files. The subsequent
  no-reload stack refresh fix `e39e309dd9` still needs actual browser verification.
- An empty reaction was rejected before writing, with a visible red top toast and
  the reason "Add at least one gameplay effect." Screenshot 21 records the alert.
- Compact trigger layout was observed at desktop size. Earlier screenshots 19/20 show
  failures before polish. The final mobile shell and compact trigger layout need fresh
  1280x800 and 390x844 captures. Chrome viewport override was reset to normal.
- New reward fields were visible. The main Rules actions incorrectly fell back to Project,
  Revert did not restore a temporary minimum edit, and labels were truncated. Those are
  the interrupted Rules fixes. The temporary value was manually restored from 4 to 3
  through its field; no reward source was saved during that check.
- Card/stance adapters passed the worker's isolated six-owner compiler roundtrip and
  focused engine tests. Fresh-runtime and editor baseline synchronization are in the
  unfinished checkpoint; GUI card-trigger-to-Properties/Play acceptance remains undone.

Original `buildordinal.json` state is preserved locally, excluded from code commits.
The task's automatically exported Studio workspace files remain under
`content/source/studio/`; copies are checkpointed under `checkpoints/2026-12-02/studio/`
for continuation without promoting those incidental exports into runtime source.
Audit captures and the small baseline action ledger are included with this checkpoint;
capture 09 remains rejected evidence due to the old IAB viewport issue.

Updated 2026-12-02. Branch: `codex/rpg-art-library-trims`.

## Checkpoint status

This remains an unfinished development checkpoint, not an acceptance or release receipt.
The branch is pushed through frequent scoped checkpoints. Preserve all work;
`buildordinal.json` is generated/preexisting local state and excluded from commits.

The old boot blockers are repaired: `playScenarios.js` and
`OpenDesignLibraryAction` now exist, Dev was integrated in `6d563059ff`, and root
observed successful Studio boot without captured errors. Scenarios and normal
runs share the central Play pane; project/portable persistence is implemented.
Naming, icons and optional main-object tag priority use the existing stores.
Canvas numeric transforms, real pointer translation, rotation and Undo were
observed by root; later layout/config refactors still need fresh browser review.
The latest core PASS predates those later edits and is not full-current acceptance.

Scoped continuation sources:

- [Canvas implementation](canvas-handoff.md): functional baseline; later seven-case
  model suite and metadata-preserving edits are recorded below.
- [Collection editors](collection-editor-handoff.md): structured source ownership
  and temporary-file verification; the old checkbox test has since been repaired.
- [Card face wording](wording-handoff.md): modes, safety checks and outstanding visual review.
- [Trigger builder contract](trigger-builder-plan.md): approved source/runtime boundaries;
  implementation is active in another worker. Its proposed-status heading is historical,
  so inspect the newest source and worker checkpoint before continuing it.
- [Initial browser audit](design-workbench-audit.md): baseline evidence only.

Outstanding: finish and review the trigger builder, rebuild current source, run
current guards and proportionate integration tests, then complete all requested
browser Save/reload/runtime checks and fresh desktop/phone screenshots. Do not
infer full acceptance from individual model tests or earlier screenshots.

## Authority and working method

- User requests root planning/management with Sol 6.1 and Terra subagents.
- Check open PRs, changelog and actual code before implementing duplicate work.
- Push small checkpoints frequently so another AI can continue after usage limits.
- Delete this task's branch and local worktree only after merge and verification
  that no unmerged edits remain. Preserve other worktrees and archives.
- Gameplay/content changes must be authored through Studio; extend missing UI first.
- Keep UI options, text, schemas and tunables in JSON and runtime behavior in code.
- Browser verification uses the in-app browser; current local preview is port 4898.

## Overlap audit

Live GitHub pull collection checked 2026-12-02: only open PR #3050 (Review to Test),
not a competing feature implementation. GitHub search returned issues despite its
PR qualifier, so the pull collection was used instead. Fetched `origin/dev` is
`e8915bc56d` at the initial audit; the branch was then behind Dev. That comparison
is historical: integration commit `6d563059ff` brought those fetched changes in.
Recent merged receipts verified against live GitHub and fetched Dev changelog:

| Existing work | Reuse |
| --- | --- |
| #3239 project/deck menu extras | Recent, rename/delete/revert, import/export, stats/test |
| #3231 field/tile context menus | Right-click/long-press and hover actions |
| #3233 types/rarities/custom tags | Extend these existing Game rules sections |
| #3230 pane actions and split Save | Reconcile new toolbar with existing wiring |
| #3226 card icon editor | Reuse assignments, templates and priority ordering |
| #3216 naming pools | Surface existing tag word pools and naming conventions |
| #3221 card text projection | Diagnose authored-description mismatch; do not replace blindly |
| #3222/#3227/#3235 art editing | Extend layer/composition controls |
| #3191/#3193/#3158 Studio JSON | Extend current config and control registry |

Rewards currently exposes class-pool filtering and class card lists; Shops exposes
class filters and smith chance. Enemy Levels already has structured act ranges.
These are reuse foundations, not evidence that the requested workflows are done.

## Requested acceptance scope

1. Centralized reusable panes, searchable text-input dropdowns, recent/relevant
   suggestions and compact contextual New/Save/Play menus.
2. Art library create/duplicate/edit/save/apply; shared tag/type/status rules;
   draggable card art, pointer rotation and numeric degrees/position/scale.
3. Mini layer stack: top index 0, right-side locks and selection, Select all,
   arrows and drag ordering. Locks reserve exact indices, including additions.
   Intrinsic background stays bottom. Preserve legacy persisted ordering.
4. Per-card artwork/name/rules layout, faithful authored wording, tag icons,
   naming pools/conventions and art-object priority in the pane.
5. Reference values as a grid, labels above with hover help, one friendly heading.
6. Save/configure/select/launch real scenarios, without accidental auto-launch.
7. Source -> Trigger -> Effects builder: selectable enemy/card/relic/external
   source, one or more effects. User explicitly confirmed BOTH gameplay and
   visual effects, shown in separate lists. Reuse declarative hook contract and
   visual event mapping; validate runnable combinations and prevent trigger loops.
8. Structured progression/reward/merchant/encounter/drop-rate/rarity/level-list
   editors: add/remove/duplicate, drag/drop where meaningful, save/export.
9. Visible top toasts: green outline success, red outline failure with concise
   reason; accessible status feedback, tooltips, short labels, few headers.
10. JSON-configured tool controls and game data; no inert settings. Verify writes
    use the same sources runtime consumes, with unrelated data preserved.

## Execution order and evidence

First preserve checkpoint and reconcile fetched Dev; repair missing dependencies.
Then assign disjoint files per wave: shared controls/scenarios, canvas/layers,
configuration editors, triggers. Root reviews integration and real-browser flows.
Run focused model/persistence tests, then core suite, then browser acceptance.
Do not publish a passing receipt for partial or untested features.

Earlier pre-expansion tests: Design Library models and shared trim precedence
passed; core suite was 164/164 before the unfinished canvas/scenario additions.
Searchable choice focused tests passed before later menu changes. Re-run after
integration. See `design-workbench-audit.md` for baseline task/click evidence.
Baseline screenshots live in `docs/qa/studio-design-workbench`; the tiny
`09-after-initial.jpg` is rejected evidence due to browser viewport trouble.

The in-app viewport helper compounded effective zoom during prior capture; avoid
repeating viewport set/reset. Read browser troubleshooting or use a fresh surface.
Final browser acceptance must track actual clicks separately from text entry and
verify save/reload, lock positions, pointer gestures, failed-save feedback and
runtime parity. Restore only test content created during this task via Studio.

## Integration checkpoint 2026-12-02

Latest fetched Dev was merged as `6d563059ff`; incoming context menus, card types,
project/deck extras and Game rules splitter persistence were retained.
The preexisting generated `buildordinal.json` was restored byte-identically after
merge (SHA256 `65CBA28C35C98EFD4C8C8988FCF5F1FC05544BCA97B267FB02172F019490A691`).
A path-only stash and temporary backup remain available; neither is discarded.

Boot recovery adds the missing scenario module over the existing real combat
sandbox, with device-local named scenarios, class/enemy/deck/seed configuration,
reference checks, and visible storage errors. Reset/Apply retain sandbox seed and
deck. Quick Save as uses the shipped selected-card action; the card header's
existing split Save remains separate. Design Library quick New/Save now target
its mounted session, deferring the action while it loads.

Verification: scenario persistence, invalid seeds/missing references and blocked
storage tests plus desktop/context-menu suites passed 30/30. Relative import
existence scan across Score Studio found zero missing paths. Core suite is still
running; browser acceptance belongs to the root session and is not yet claimed.
The no-literals guard remains red from unfinished checkpoint modules and the new
scenario modules needing registry/config cleanup; do not treat this as a finished
PR. Canvas and complete rules/source-trigger editors remain outside this wave.

Core verification completed with exit 0: `node tests/run-node.mjs --no-selftests
--no-discovered`. Its linkcheck linked 3865/3865 module graphs; its fixed-seed
runsim completed 20 runs with zero crashes or softlocks. Many mechanic tests
remain deliberately disabled by repository configuration. Root observed Studio
boot without captured browser errors; quick dropdown interaction needs retest.

Scenario routing follow-up: the existing scenario controls and playable combat
arena now move together into `play-game-host`, so Customize > Play shows them.
One Play mode selector switches between Local game and Scenario; quick Choose,
Configure and Launch select Scenario, while primary Play restores Local game.
A DOM ownership test verifies one arena, no duplicate fields and reversible view
visibility. Menu wiring is idempotent; the single-click unit checks both opening
and closing after duplicate registration. These five focused tests pass.
Root found keyboard dropdown operation works; IAB mouse-coordinate distortion
made its mouse observation inconclusive, so real mouse acceptance uses Chrome.

Scenario continuity checkpoint: named scenarios now belong to `state.scenarios`
and the existing draft/project snapshot, including undo/redo and project export.
Save scenario stages a project draft; Save project explicitly persists it.
Import/export uses a versioned scenario JSON file and validates before changing
the project. Import device scenarios explicitly merges the old device list;
opening another project never imports or substitutes that legacy list.
Top toasts report saved/imported/exported/started success or an explicit failure.
Focused scenario/chooser/Play-host tests passed 9/9 after these changes.

Naming, priority and picker checkpoint: Customize > Naming reuses the same live
Weights editor, preserving the prior Weights filter and search when returning.
Card/Item context switches retain the single editor and unsaved inputs (dock
suite 24/24). Card icons was already a first-level Customize choice.
Game rules section now has a stable accessible label separate from its value.
Main object priority is an optional ordered list of mapped tag IDs, edited with
the existing searchable list and collection drag controls. Runtime tests cover
explicit order, duplicates, unknown IDs and fallback (17/17 art tests); the
priority form test proves mapped options and isolated edits. No production
priority values have been authored. Native-source disposal removes orphaned
chooser wrappers; searchable controls tests pass 5/5.

Canvas UI follow-up targets the real preview ID for centering, keeps each layer
in a single grid row with the lock icon and selection checkbox at the right,
and gives short transform labels full hover help. Icon gesture controls retain
their existing handlers and accessible labels; model tests remain 6/6.
Review also found scenario class selection being overwritten by an assigned deck
class. Scenarios now pass an authoritative class option; ordinary Test deck keeps
its existing class-following behavior. Legacy device imports validate the full
portable shape and catch unavailable storage before mutating a project.

Contextual card Save checkpoint: the card header now calls SaveCurrentCard,
which submits only the selected card's delta to the existing Studio save
controller and backend. It does not call project Save or Game rules export.
Only that card's sent snapshot becomes saved; other edited cards, pending removals,
art/deck/template/weight drafts and edits made during the request remain dirty.
A removed or unsupported selection sends nothing. New custom cards use the same
validated merge and build path. Online export contains only the selected card.

Verification: contextual Save uses a throwaway repository and real backend merge;
four cases cover isolation, new/deleted selection, online export and in-flight edits.
Those plus controller/baseline tests passed 30/30; backend/pack suites passed 21/21.
Root browser verification of the final header Save is still pending.
The four workspace-export files produced by the earlier all-workspace Save remain
untracked and preserved; this checkpoint does not stage, discard or overwrite them.

Reusable contextual action checkpoint: `studio/componentActions.js` registers a
provider returning null when inactive or `{ label, new, save, saveAs }`, with each
action exposing `{ enabled, run }`. Refresh notifies only shell listeners; it does
not redraw the component. New widgets can register without editing menu wiring.

Top New/Save and the current-component/Save as menu entries use that active
provider. Cards call the selected-card save button, decks reuse their commands,
and Library/Triggers register their own operations. Missing operations are
disabled; unregistered views explicitly fall back to the labelled Project scope.
File Save/Ctrl+S keeps existing project semantics, and the menu offers an explicit
Save project entry. Labels, titles and identifiers stay in JSON; registry and
quick menu files retain zero literal budgets. The malformed card Save caret is
corrected. Triggers hides the unrelated selected-card preview and card strip.
Registry, dock and desktop-menu tests pass 41/41; final browser context switching,
Save as and inactive/disabled-state acceptance remain with root.

Context fallback follow-up: top Project actions initially painted before the
asynchronous project session existed. Project initialization now refreshes the
registered shell actions, and dropdown opening refreshes current availability.
Default-project Save ends with the existing project-saved confirmation after the
snapshot is stored, instead of leaving the backend's unchanged-files message.
Project-session and action-registry suites pass 31/31. Scenario portable-file
export remains browser-unverified: root saw the exported feedback but did not
observe a completed download; the shared download helper is unchanged.
## Structured Core rules and contextual actions (2026-12-02)

New `contentEditor/sections/rewardShopRules.json` exposes the actual Core reward offer,
rank-up, eligibility and equipment-group settings; merchant price arrays, rank odds,
copy/removal/trader and smith services; equipment drop and rarity weights; flask/card
chances, pity, cinder ranges, element/starting-rarity availability; and active Core
progression multipliers. These are editor configuration only: production values were
not changed. Existing searchable section selection and scalar/list/object controls are reused.

Game rules registers the current entry with the shared New/Save/Save As registry.
New and Duplicate As are enabled only for existing template-capable sections. Other
fixed settings disable those actions. Current-entry Save uses the existing guarded
file writer and queued baseline, preserving unrelated same-file and other-file drafts;
shared-root reward/shop forms explicitly own only their configured fields. Stale partial
saves retain drafts. The separate local Game rules toolbar Save still saves all loaded
dirty rules files; its existing behavior is not represented as a current-entry action.
Unrelated card strip/header are hidden in Rules. Component catalog and miniature updated.

Verification: config/store/templates/create + entry-save tests passed; temporary-file
backend test confirms one branch persisted while another stays dirty; identity-based
array save, shared-root ownership and stale refusal are covered. Literal ratchet passes.
Fresh browser QA of these additions remains outstanding. Equipment group creation and
arbitrary schema editing remain unsupported; existing equipment groups are editable.
Text id lists preserve canonical/legacy ids but are not all source-backed selectors.
Scenario portable download remains unverified in browser; no full acceptance claim.
