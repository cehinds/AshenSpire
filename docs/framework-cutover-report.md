# Data-Driven Property Framework — replacement candidate & cutover report

> **Engine authority:** [ADR-001](architecture/ADR-001-engine-authority.md) makes `engine/runtime`
> the rules authority. This framework is frozen (fixes only) and folds into `engine/core` (MG-F12.3).

Status: **complete replacement candidate delivered; cutover NOT performed.**
Per the framework contract's own failure path (`One-shot replacement and atomic
cutover`): when any required gate is not PASS, the current runtime is preserved
and every failure is reported. This document is that report, and the standing
boundary until a recorded cutover decision closes it.

Run the gate yourself:

```sh
node tools/framework-gate.mjs            # report mode
node tools/framework-gate.mjs --cutover  # exit 0 only on full SUCCESS
```

## What the candidate is

Everything under `src/framework/` plus the authored data in
`content/framework/` (compiled to `src/framework/data/` by
`tools/framework-data-build.mjs`, `--check` guards drift):

| Layer | Home | Contract section |
|---|---|---|
| Canonical registries (Property/Term/Asset/Content/Confirmation/Theme) | `src/framework/registries.js`, `schema.js` | Canonical relational model |
| Deterministic property compiler | `src/framework/compiler.js` | Deterministic compiler |
| Card lifecycle & zones | `src/framework/lifecycle.js` | Card lifecycle |
| Cost compilation & atomic alternative costs | `src/framework/costs.js` | Cost compilation |
| Deck composition, weapon card plans, unarmed fallback | `src/framework/deck.js` | Deck composition, Unarmed fallback |
| Mana & Stamina rules | `src/framework/resources.js` | Mana and Stamina |
| Weight Class & Dodge Roll | `src/framework/weight.js` | Weight Class and Dodge Roll |
| Whitelisted inheritance (PERMITS relations) | `src/framework/inheritance.js` | Whitelisted inheritance |
| Shared presentation (components, tooltip engine, confirmation grammar, fitText) | `src/framework/presentation/` | Shared presentation system, Modal grammar, Tooltip behavior, Theme and layout data |
| Legacy importer (every legacy entity — 395 at this commit) | `src/framework/importer.js` | One-shot replacement |
| Complete validation + known-bad corpus | `src/framework/validate.js`, `tests/framework.test.mjs` | Complete validation |
| Cutover gate | `src/framework/candidate.js`, `tools/framework-gate.mjs` | Cutover gate |

Nothing in the running game imports `src/framework`; the legacy runtime
(`src/content` + `src/engine` + `src/ui`) remains the sole production
authority. That is the contract's required posture for a candidate that has
not passed every gate — no mixed old/new authority.

## Gate status (2026-09-01, this tree)

| Required gate | Status | Evidence |
|---|---|---|
| schema and reference validation | **PASS** | `validateAllContent` — zero failures over authored + imported rows |
| property-conflict and cycle validation | **PASS** | every entity compiles; conflicts/requirements/cycles checked; known-bads observed red |
| complete entity counts | **PASS** | 395/395 legacy entities imported (196 cards, 41 equipment, 50 statuses, 19 enemies, 4 classes, 55 relics, 7 flasks, 22 locations, 1 UI surface — read from `importLegacyContent(contentBundle).counts` on 2026-09-02; the card count moved from 195 when the smithing branch authored a card, the location count from 20 when the first quest chain authored two events) |
| asset and terminology validation | **PASS** | typed fallback chains terminate; zero terminology drift against legacy keywords |
| save compatibility | **PASS** (data level) | every imported entity carries its legacy id verbatim; the candidate never reads or writes a save |
| unchanged-gameplay equivalence | **PASS** (data level) | all 180 legacy cards round-trip: type, cost, manaCost, keywords, damage school, targets reconstruct exactly from compiled properties. Runtime replay equivalence is gated by the regression suite. |
| approved new-mechanics acceptance | **NOT_RUN** | stamina/weight/dodge/seal/recall/alternative-cost services implemented and unit-tested; acceptance sign-off is a human decision, not this tool's |
| responsive UI and accessibility | **PASS** (component level) | accessible-name/tooltip-fallback walks and measured contrast pairs; browser-level responsive proof stays with the existing shot tooling |
| full regression suite | **PASS** | `tests/framework.test.mjs` 43/43 green; `tests/run-node.mjs` green (the one baseline red, test 19, was fixed upstream by the item-upgrade redesign merged in #507) |
| proof that legacy runtime authority is unreachable | **FAIL** (by design, honestly) | cutover has not been performed; legacy consumers still read `src/content`/`src/engine` directly |

## Port progress (legacy consumers now deciding through the framework)

The port runs behind the legacy interfaces via `src/framework/bridge.js`
(attached to every `createRegistries()` result as `registries.framework`).
Decisions run on the RESOLVED card def — upgrades and mods can change
keywords — mapped through the importer's one card-mechanics mapping, and a
framework test sweeps every card, base and upgraded, proving bridge
decisions equal the legacy keyword rules.

| Decision | Legacy home | Now decided by |
|---|---|---|
| Innate draw-pile ordering | `engine/combat.js`, `engine/coopCombat.js` | `lifecycle.innate` via bridge `isInnate` |
| Unplayable play-legality | both engines + `ui/screens/combat.js` (×2) | `internal.unplayable` via bridge `isUnplayable` |
| After-play placement (exhaust / power removal / discard) | both engines | `destinationAfterPlay` via bridge |
| End-turn fate (retain / ethereal / discard) | both engines | `endTurnCleanup` via bridge |
| Keyword names + tooltips | `ui/components/card.js` | TermRegistry via bridge `keywordDisplay` |
| Card cost profile (action/mana/stamina, X, Power reduction) | both engines + the end-turn playability pulse | `compileCosts` via bridge `costProfile` |
| Load/quit confirmation severity | `main.js` (both dialogs) | ConfirmationRegistry via bridge `confirmationTone` |
| Status/stance names + tooltips on card faces | `ui/components/card.js` | per-bundle framework TermRegistry (`registries.frameworkTerms`) |
| Option-decision interaction router | `ui/components/smithUpgradeModal.js` (first consumer) | adopted behind `src/framework/optionDecision.js` |
| Status/stance display words everywhere else (combat subject/status rows, proc bars, stance chips, poise/stagger tooltips, coop board, arcane-exposure labels, fx `statusInfo`) | `ui/screens/combat.js`, `ui/screens/coop.js`, `ui/components/arcaneExposure.js` | overlay `withStatusWords`/`withStanceWords`/`statusDisplay` — words from the framework TermRegistry, mechanics and icon/tint fields ride through untouched |
| Routed-interaction surface (`armHold`, `armInspect`, `beatArmer`, `holdMs`, `HOLD_POINTER_SLOP`) | `ui/components/holdconfirm.js` (all ten screen/component consumers) | same adoption behind `src/framework/optionDecision.js`; `holdconfirm.js` remains the one implementation |
| Status-effect SEMANTICS (stacks, meters, decay, procs, resists, mult/add/flag/cap modifiers) | `engine/statuses.js` (consumers: both engines, `actions.js`, `triggers.js`) | adopted behind `src/framework/statusSemantics.js`; `statuses.js` remains the one implementation, with a full-surface door test |
| Card-face cost/mana/stamina badges | `ui/components/card.js` (read `def.cost`/`manaCost`/`staminaCost` directly) | framework `costProfile` numbers + TermRegistry badge words (previews keep their own resolved numbers); equivalence proven by the every-card cost sweep |

Two legacy rules the contract does not name are preserved in the framework
lifecycle explicitly: an Ethereal card in hand Exhausts at end of turn
(Retain wins on a card carrying both), and a played Power is removed from
play (Exhaust still wins on a Power that carries it).

`content/framework/` is registered with the content pipeline's stray-source
sweep: a framework JSON without its generated mirror in
`src/framework/data/` still fails by name.

Every consumer-facing decision surveyed for the port now routes through a
framework home (rows above): lifecycle, costs, terminology, confirmation,
composition, the interaction router and its hold/inspect/beat surface,
status/stance words everywhere, status-effect semantics behind the
adopted door, and the card-face cost badges. What remains open before the
cutover gate can flip is not porting work: the owner-gated items below
(unarmed package enablement, weapon-art slot management's unauthored
mechanics, contradictions 1–5's unauthored numbers and id policy).

### Two reconciliation rulings — DECIDED (owner, 2026-09-01)

Surveyed for tranche 3, decided by the owner, and executed in tranche 4.
Both rulings adopt the legacy design as the framework's implementation, with
the authority boundary moved to a framework door module:

- **Deck composition — ADOPTED.** `src/framework/deckComposition.js` is the
  framework door; it re-exports the shipped composition
  (`WeaponDeckCompositionService` + the role-plan functions) as the
  framework's implementation, and consumers outside `loadout.js`
  (`engine/save.js`, `model/equipmentPresentation.js`) compose through it.
  Contract-new outputs on top of the adoption: **grantedCards and
  weaponArtDefaults are built and dormant** — `WeaponCardPackageModel`
  validates both by name, and `reconcileGrantedCards` (exposed through the
  door, run by every authoritative `stampDeck`) composes them with
  deterministic, save-stable instance ids: they appear at creation and on
  equip, and leave the deck with their armament on unequip, idempotently.
  Tests prove no shipped armament authors either (composition unchanged)
  while a fixture composes, unequips, and re-equips exactly. Still open:
  the unarmed Evasive Guard / Dodge Roll package (an enablement decision —
  it changes the shipped unarmed fallback), and weapon-art SLOT management
  (blacksmith install/replace); `src/framework/deck.js` stays their
  specification.
- **Confirmation level rule — ADOPTED.** `src/framework/confirmationRule.js`
  re-exports `consequence.js`'s fail-closed derivation as the framework's
  level rule for effect-carrying choices; `ui/screens/event.js` resolves
  through it. The ConfirmationRegistry keeps the static surfaces; the
  tap/hold interaction router still ports under shared presentation.

The original findings, kept for the record:

1. **Deck composition.** The shipped composition splits across the legacy
   homes: `WeaponDeckCompositionService` (`src/model/loadout.js`) composes
   the ATTACK slots — ceil/floor right/left split, two-handed offhand
   conflicts, shield-fallback rules, the unarmed attack profile from
   balance data, deterministic fingerprinted plans (the 67-check
   weapon-package suite proves it) — while guard and technique slots are
   composed and REPLACED from equipment too, through the role plan:
   `equipmentKitPlan` → `startingDeckRefs`' role copies at creation, and
   `stampDeck` re-resolving every non-attack role's card from the equipped
   profile after swaps and loads. The framework's `src/framework/deck.js`
   covers that scheme AND the contract-NEW outputs no legacy path composes
   at all: granted cards, installed weapon arts, and the specific unarmed
   Evasive Guard / Dodge Roll fallback package. Cutover needs
   ONE reconciliation decision — adopt the legacy service as the
   framework's attack-slot implementation (recommended: richer and
   battle-tested, with the contract model as its specification), or rewrite
   it onto the contract model (loses behavior unless every legacy rule is
   re-authored: shield/priority-ref handling, AND the data-owned
   role-source priorities — `roleSources.guard` resolves ONE source
   left-before-right where the contract model cycles both hands' guards,
   `roleSources.technique` resolves right-before-left and the contract
   model never consumes a technique card at all, and each role has its own
   unarmed profile) — and EITHER ruling must explicitly carry the
   contract-new outputs forward: they are approved-new-mechanics work that
   no adoption of existing code delivers by itself, and a cutover that
   omitted them would silently drop contract mechanics. Until that ruling,
   bridging one composer through the other would be motion, not authority.

2. **The option-decision confirmation LEVEL rule.** `src/model/consequence.js`
   derives bindingness from an effect list's ops, FAIL-CLOSED over a
   positively-known-safe set — a designed safety property ("a hand-kept
   list cannot know what it was not told"). Mapping its dynamic decisions
   to static ConfirmationRegistry rows would weaken that property. The
   recommended reconciliation: the registry keeps owning STATIC surfaces
   (load/quit — ported), and the fail-closed derivation is adopted as the
   framework's confirmation-level rule for effect-carrying choices.
   Scope note: this covers the CLASSIFICATION only. The interaction router
   itself (`optionDecision.js`/`holdconfirm.js` — tap-to-review vs
   hold-to-commit) is presentation behavior and remains in the shared
   presentation tranche above; adopting the derivation does not discharge
   porting that surface.

## Unresolved contradictions (reported before cutover, per the contract)

> **Rulings (2026-09-01, owner-authorized "fix that"):** 1, 3, 4 and 5 are
> RESOLVED BY ADOPTION and 2 is RESOLVED for armaments from the authored
> `weapons.csv` columns (armour weight = `poiseThreshold`, A-side) — see
> `docs/framework-migration-checklist.md` §B for each ruling and the one
> remaining unauthored number (armour `defenseRating`). The list below is
> kept as the record of what was reported.

1. **Legacy armour ids are not globally unique.** `outfits.csv` ids are unique
   per class only. The import key is `armor.<classId>.<id>`; the legacy pair is
   preserved in `explicitOverrides` so save identity is untouched. Cutover
   needs a decision on whether armour gets globally unique authored ids.
2. **The contract's equipment fields are unauthored.** `itemWeight`,
   `attackRatingBonus`, `defenseRating` exist in no legacy table; they import
   as inert `0`, which keeps the Weight Class system dormant (everything is
   Light at zero load). Cutover needs authored weights per armament/outfit —
   numbers this candidate must not invent.
3. **The contract's rarity ladder (`BASIC…MYTHIC`) omits `uncommon`,
   `starter`, `special`, `boss`** — all live legacy rarities. The importer
   accepts the union; the canonical ladder needs an owner's ruling.
4. **Legacy card type `power`/`curse`/`status` and `X` costs** are outside the
   contract's named classifications and cost model. They are preserved as
   classification properties and `{amount: 0, variable: true}` parameters;
   the contract does not define their replacement, so none was invented.
5. **`staff` armaments** import as category `WEAPON` (the contract has no
   STAFF category); the legacy kind rides in `explicitOverrides`.
6. **Stamina/weight/dodge starting-resource feasibility** — the contract
   itself flags "Starting-resource feasibility and Guard stacking require
   explicit balance validation." The services are implemented and tested;
   the balance validation over real class loadouts is future work with the
   balance owner.
7. **Baseline red resolved upstream:** legacy test 19 (Whetstone Memory)
   was red on `dev` when this candidate was built; the item-upgrade
   redesign (#507) rewrote both the mechanic and the assertion, and this
   branch carries that fix via merge. This candidate's tree diffs against
   `dev` as pure additions.

## What cutover will take (in order)

1. Owner rulings on contradictions 1–5 (the two reconciliation decisions
   are DECIDED and executed — see above; the contract-new composition
   outputs they gate remain open build work); author the missing
   equipment data.
2. Port the legacy engine/UI consumers to the framework services and shared
   components (the candidate's services are drop-in shaped; the port is
   mechanical but wide).
3. Human acceptance pass on the new mechanics.
4. `node tools/framework-gate.mjs --cutover` green, then one recorded atomic
   switch and the `assertNoLegacyRuntimeAuthorityRemainsReachable` proof
   (no production import of `src/content`/`src/engine` outside the framework).
