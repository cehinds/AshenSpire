# Trigger builder checkpoint

Implemented in `a1008d5f99`, `9b351fb5d9`, `f79d08dcd2`, `ac036b9916`,
`76f9089eb9`, `a8c5141c5c`, with first-level routing in `e3afe2e468`.
This is development work, not a browser acceptance or release receipt.

## Runnable scope

Customize > Triggers opens the shared searchable pane, also available from Design.
Owner adapters resolve existing relic property assignments, ordinary/feature-owned
status hooks, and canonical enemy sheet phases. Shared property consumers are shown.
Direct Core card Played / End turn in hand lifecycles and the three canonical class
stance hook owners are now supported. Combat maneuver module settings stay in Game rules.
Sources are supported exact card/move/relic/status/stance IDs, Any event source,
or Owner's event where the receipt actually identifies its source.
Gameplay and Visual lists support add/remove/duplicate, drag reorder and arrow buttons.
New reaction, Save, canonical reload and Delete reaction are implemented.
The initial owner is an explicit choice; contextual New/Save follow that owner.
Reload retains stable reaction identity, including after a reorder; Delete reports removal.

Gameplay writes nodeEffects, the status's owning source, or the enemy sheet.
Visual bindings default empty in `content/source/combatVisualBindings.json`.
Their consumer reads the active registry and actual confirmed outcome receipts.
Stable authored `reactionId` propagates through trigger actions to receipts;
property mounts also carry their actual propertyTag. A binding matches the owner,
reaction ID and property tag, so another reaction's same-kind outcome cannot play it.
Shared-node edits retain other owners' visual bindings; deleting that shared reaction
removes every binding to the deleted ID.

The transaction reserves the shared ContentGate exclusively, acquires the repository
build lock, then sorted source path locks. Ordinary content PUT now shares the build
lock across writing and rebuilding. Every source hash is checked before any write.
Sources, generated trees, runtime history, character rows and enemy-sheet outputs are
restored on failure. Builds run under the lock token and owner compilers are rebuilt.
Fresh reference reads use an isolated worker so an already-running server sees rebuilt
definitions rather than stale ESM imports.
Reference reads project the actual default Core profile, including Core card IDs.
Visual rows have optional closed profileCore scope; legacy unscoped rows remain valid,
and only the matching core's rows enter that active registry.

Card gameplay writes direct effects/onTurnEndInHand arrays and stable presentation-only
reactionIds, rebuilding the existing full card pipeline and both visual/runtime consumers.
Real engine parity tests show identical state, piles and RNG with and without those IDs.
Class stance hooks write their actual `content/source/stances.json` definitions.
The projected-profile roundtrip exposed an enemy projection gap: the profile had the
phase but the active registry did not. Enemy projection now mounts explicitly identified
authored reactions while retaining existing legacy threshold phases unchanged.

## Evidence

- 57 focused tests passed: adapters, conflict rollback, runtime effect order/gates,
  distinct per-reaction visuals, actual enemy phase provenance, co-op seat fallback,
  ordinary Save/gate behavior and existing customization pane interactions.
- Literal ratchet passed; the three new pane/model/rows modules each have max 0.
- A real isolated compiler test copied runtime/tool sources into a temporary directory,
  saved relic, feature status, enemy, class stance, Played and End turn in hand reactions,
  ran the real owner pipelines, then verified canonical reload and projected runtime data.
  All six cases passed; card cases each run the existing six-step card/visual rebuild.
- Runtime tests use real combat hooks and executeAction. Visual projection preserves
  player state and RNG counters. No production balance values were edited for tests.
- Root owns real-browser acceptance, screenshots and restoration of GUI test samples.
  No trigger-browser acceptance is claimed here.

## Remaining scope

No card.hooks or relic.triggers are written. New property assignment creation remains
outside this slice. Combat maneuver settings are not class-stance listener definitions.
The operation catalog currently exposes six real operations. Unsupported scripts and
known unbounded operation self-feedback are refused; this is not universal cycle proof.
Enemy hpBelowPct and other existing richer phase payloads remain preserved and read-only;
only explicit identified builder phase reactions are editable/deletable in this pane.
The pane's new enemy reaction choices use bus events.

Restart the local `--editor-write` server before checking the new route/schema.
Preserve preexisting buildordinal and other agents' edits. Do not merge or publish.
