# Trigger builder design for review

Status: proposed contract, no runtime or production content changes.

## Outcome

Author one reaction in Studio with Owner -> Source -> Trigger -> Effects.
Effects shows separate Gameplay and Visual lists.
Save writes canonical sources and rebuilds their runtime consumers.
Unsupported combinations remain unavailable with a reason.

## Verified ownership and gaps

| Listener owner | Canonical authoring source | Runtime consumer | Builder boundary |
| --- | --- | --- | --- |
| Relic/property | `content/source/nodeEffects.json`, existing node/tag assignment in `tagging.csv` | `tools/content-build.mjs` compiles propertyRuleEffects; `triggers.js` walks property mounts | Reuse existing assigned node first; creating a new node needs a coordinated CSV transaction |
| Status | Feature-owned status: its feature family file; otherwise `content/source/statuses.json` hooks | Feature compiler/status registry then status hook bus | Never edit a compiled feature status row |
| Stance | Owning module settings or canonical legacy stance source resolved from registry provenance | Stance registry then stance hook bus | Current Studio section points at `games/ashenspire/bundles/core/bundle.json`, not a universal standalone stance file |
| Enemy | `games/ashenspire/packs/core/enemies/<id>.json` behaviour.phases | Enemy sheets compiler then enemy phase bus | Preserve phase payloads and existing hpBelowPct semantics |
| Card | Core card file via Cards save | Card action lifecycle: effects and onTurnEndInHand | No arbitrary card hooks; offer supported lifecycle only |
| External | Event source filter, not an engine listener owner | Existing event receipts | External is not a new global always-on listener |

The relic validation message names `propertyRuleEffects.json`, but that source file does
not exist in this checkout. The owning compiler reads nodeEffects and emits the generated
propertyRuleEffects table. Do not follow the stale validator wording into a new source file.

Existing grammar is `{on, if?, do, once?, limitPerTurn?}`.
TRIGGER_EVENTS and PREDICATES are closed enums in `src/model/schemas.js`.
`eventSourceIsOwner` and `eventTargetIsOwner` preserve co-op seat identity.
`emit` propagates `cardId`, `moveId` and `triggeredBy` from action provenance.
Exact card/move/relic matching has no current predicate.

Existing visuals consume confirmed receipts in `src/model/combatEffectEvents.js` and
`src/model/combatEffects.js`, with code-authored maps in combatDefenseEffects/combatEffectRules.
They must remain presentation-only.
The generic content PUT endpoint uses baseHash and the ContentGate, then RebuildAfterSave.
Its current rebuild rules cover balance JSON and selected core pack files, not all owner
files above; saving hooks alone cannot claim fresh runtime parity.

## Smallest complete vertical slice

1. Choose an existing relic with an already assigned property node.
2. Show its canonical node and all other consumers before editing a shared rule.
3. Choose event Source = Owner and Trigger = existing supported bus event.
4. Author one or more existing DSL effects plus a separate list of existing visual IDs.
5. Persist gameplay into that node's existing triggers; persist visuals into a new canonical
   receipt-binding catalog whose generated module is read by combatEffectEvents.
6. Save both sources under one checked transaction, or refuse the combined save before any
   write. Add owner build steps and return changed generated files.
7. Reload Studio and launch a configured scenario equipping the relic. Verify one gameplay
   change and one visual, then verify disabling visuals leaves engine state/RNG unchanged.

This slice requires no card-hook extension and no exact-source predicate extension.
It exercises both real consumers, source provenance, multi-effect UI, save, reload and play.
The first implementation must include the visual consumer; a stored visualEffects field
without a consumer is not a completed slice.

## Proposed SPEC additions, before engine implementation

### Exact event source matching

Add a closed predicate `eventOriginIs` with one discriminator and ID:
`{p: 'eventOriginIs', kind: 'card'|'move'|'relic'|'status'|'stance', id: '<registry-id>'}`.
Card compares event.cardId; move compares event.moveId; the other kinds compare the
same kind and ID in event.triggeredBy. Missing provenance always returns false.
The predicate never searches recent events or guesses from display names.
Owner/source entity identity remains a separate predicate, preserving co-op semantics.
Validation rejects nonexistent IDs and incompatible events where the receipt contract
cannot carry the chosen provenance. Enemy entity-ID filtering needs a separate explicit
entity predicate; a move ID is not an enemy definition ID.

### Presentation bindings

Propose a canonical `content/source/combatVisualBindings.json` list.
Each binding has stable ID, event name, closed receipt matcher, and ordered `visuals`.
Matcher vocabulary is deterministic: cardId, moveId, triggeredBy kind/id, status,
source/target owner relation, and confirmed-outcome gates. No random predicate.
Each visual references an existing visual kind and a supported recipient projection.
The matching engine returns plans; UI consumes them alongside stock plans.
Explicit duplicate policy: dedupe identical kind+recipient within one receipt.
Visual bindings never enqueue actions, mutate game state, spend trigger gates or emit
new engine events. A visual-only binding cannot wake gameplay listeners.
No generic new event payload fields are synthesized to make a binding appear supported.

### Loop prevention

Reject unbounded event-effect cycles in the authoring validator.
Build a conservative event-emission graph from the existing operation catalog, including
status hooks/property listeners reachable from the selected operation.
A cyclic component must cross a finite existing once/limitPerTurn gate; unknown scripted
emission paths are refused by this builder with an explicit explanation.
Do not silently cap chains or alter existing authored gameplay behavior.
The builder uses the existing finite gate semantics; no new implicit per-trigger default.

## Coverage after the first slice

- Owner adapters expose read/edit/write/provenance/build/validate with capability lists.
- Relics initially edit existing node assignments; new relic-only rule creation adds atomic
  nodes/tags/tagging/nodeEffects persistence and displays sharing consequences.
- Feature statuses edit their feature source through its compiler; ordinary statuses edit
  hooks directly. Feature method rules and bus hooks remain distinct forms.
- Enemies edit sheet phases and compile through enemy-sheets; preserve non-bus phases.
- Cards offer Played effects and End turn in hand only. Source filtering for another card
  requires an actual bus listener owner and the reviewed exact-origin predicate.
- External sources require an existing listener owner and a supported event/provenance pair.
- Stances resolve actual source ownership rather than writing to a guessed global file.

## Verification and review gates

- Fixture-driven read/edit/save tests preserve unrelated bytes and unknown fields.
- Atomic multi-file conflict/failure tests prove no partially saved combined reaction.
- Schema/parser/engine parity tests cover each new predicate, missing provenance and co-op.
- Compiler roundtrips exercise every supported owner adapter.
- Runtime fixtures assert multiple gameplay effects fire in order and visuals observe the
  same confirmed receipt without changing RNG or engine state.
- Negative tests reject unsupported card hooks, relic.triggers, invalid IDs and cycles.
- Root GUI: choose owner/source/event; add/remove/reorder both lists; save/reload; launch
  scenario; confirm effects, concise failure toast and no accidental auto-launch.

## Requested root decisions

Approve the first slice and proposed SPEC contracts before runtime changes.
Review exact-origin predicate naming and whether enemy-definition filtering is in the
first follow-up; it must not be conflated with move provenance.
Review canonical visual catalog ownership and stock-visual dedupe behavior.
