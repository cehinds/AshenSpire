# `stances` module guide

Give cards and enemies named maneuvers and resolve directed advantage, evasion and stagger policy.

**Status:** Listed in `ashen.core@1.0.0`.
Runtime scope: Configured maneuver identities, matchup edges, evasion chance and bounded stagger; calculations execute in the host adapter.

## Authoring example

Add one override to `games/ashenspire/game.json`; leave other bundled modules inherited:

```json
{
  "formatVersion": 1,
  "core": "ashen.core@1.0.0",
  "modules": {
    "stances": false
  }
}
```

The object form below changes only one setting; bundle defaults and other module selections remain:

```json
{
  "modules": { "stances": { "include": ["attack", "smash", "defend", "counter", "sweep", "prepared"] } }
}
```

That object is only meaningful when the module is supported by the selected bundle. Catalog status does not promise runtime behavior.

## Settings and inheritance

Settings live in `games/ashenspire/modules/stances/settings.schema.json`; shipped defaults are in `defaults.json`. Every listed setting is required after resolution unless the schema marks it otherwise.
- `/mode` (type enum; default `"configured"`; allowed "legacy", "configured"): Validated setting; no configured gameplay behavior is promised unless listed in Runtime scope above.
- `/include` (type array; default `["attack","smash","defend","counter","sweep","prepared"]`): Unique supported maneuver IDs.
- `/matchups` (type object; default `{"attack":["smash","prepared"],"counter":["smash","attack"],"smash":["defend","prepared"],"sweep":["counter","smash"],"prepared":["defend","counter"]}`): Directed edges: key is attacker, array lists the stances it beats.
- `/advantageMultiplier` (type number; default `1.25`; range 0..100): Provisional advantage damage multiplier.
- `/defenseMitigation` (type number; default `0.25`; range 0..1): Reduce incoming direct damage by this fraction when the defender's included stance beats the incoming maneuver in `matchups`. `0` disables mitigation. Applies once before Block/Poise in Core and the Current grouped defense adapter; existing offensive bonuses remain. Old saved resolved profiles missing this setting retain zero mitigation.
- `/builtInBenefits` (type boolean; default `true`): `false` turns off each stance's own bonus (`stanceBenefits` in fixCoreMechanics.json); stance weaknesses stay.
- `/sameStanceDiscount` (type boolean; default `true`): `false` turns off every same-stance cut and bonus: the SP and Mana cuts, the effectiveness bonus, the Martial and Magic Adept cuts, the spell-chain Mana cut and the Counter reaction discount; matchup advantage stays.
- `/ruleset` (type enum; default `"maneuvers"`; allowed "maneuvers", "triangle"): `triangle` plays attack, defend, smash and skill under `/triangle`; absent is `maneuvers`.
- `/triangle` (type object): attack beats smash, smash beats defend, defend beats attack; the winner's damage or Block takes `winnerMultiplier`, the loser is unchanged, and skill never wins or loses. `map` and `byEffect` give every card and enemy move one of the four; `overrides` fixes a card by id.
- `/evadeFailureMultiplier` (type integer; default `2`; range 0..1000000): Damage multiplier when an evade fails.
- `/accuracyPolicy` (type enum; default `"chance"`; allowed "chance"): Current host accuracy policy is chance.
- `/staggerPolicy` (type string; default `"legacyAdapter"`; minLength 1): Host adapter stagger policy; treat as provisional.
- `/accuracyBase` (type number; default `0.75`; range 0..1): Base hit chance in [0,1].
- `/accuracyWeight` (type number; default `0.02`; range 0..1): AR−DR contribution to chance.
- `/minimumHitChance` (type number; default `0.05`; range 0..1): Lower hit-chance clamp.
- `/maximumHitChance` (type number; default `0.95`; range 0..1): Upper hit-chance clamp.
- `/accuracyStat` (type enum; default `"ar"`; allowed "ar", "dr", "accuracy", "evasion"): Supported rating key: ar/dr/accuracy/evasion.
- `/evasionStat` (type enum; default `"dr"`; allowed "ar", "dr", "accuracy", "evasion"): Supported rating key: ar/dr/accuracy/evasion.
- `/staggerOnAdvantage` (type boolean; default `true`): Provisional rule that an advantage can stagger.
- `/staggerManeuvers` (type array; default `["smash"]`): Maneuvers eligible for that provisional stagger.
- `/staggerLimitPerTargetPerRound` (type integer; default `1`; range 0..1000000): Maximum stagger triggers for a target during a round.

The exact provenance is recorded in `games/ashenspire/bundles/core/bundle.json`: module defaults are the base, selected bundle settings and `policyBindings` apply next, and the author object applies last. Arrays replace the inherited array. If a field has no bundle binding, its module default is inherited unchanged. `false` disables; `true` selects inherited defaults; null has no removal meaning. Unknown keys and invalid values fail validation.

## Content changes

Card maneuver identities are in games/ashenspire/packs/core/cards.json; numeric policy is in provisionalPolicies.json. Edit the directed `matchups` map or included maneuvers in this settings object. Advantage values and automatic stagger are provisional policy, not confirmed permanent balance.

The referenced pack JSON is gameplay authoring data; it is not executable module code. Keep stable IDs and update every reference when renaming an item.

## Disable behavior, portability and checks

Neutral stance is the explicit fallback; disabling presentation does not change the action timing.

The current export requires `ashen.legacy-adapter@1`; it is host-dependent and does not claim a portable rules VM. Unsupported configured modules or values should fail validation rather than silently omit their behavior.

Validate the actual author file with:

```sh
node tools/game-config.mjs validate --input games/ashenspire/game.json
node tools/game-config.mjs check
```

For runtime changes, use the focused tests in `tests/game-profile-run.test.mjs` and the matching module tests. A passing resolver check proves schema/resolution only, not that every host behavior is covered by browser acceptance.

Core order: base plus AR, outgoing/incoming status modifiers, attacker advantage and defender mitigation, floor, Evade outcome/failure multiplier, then configured defense pools. Current multiplies the existing offensive stance factor by `(1 - defenseMitigation)` before its existing once-per-action rounding and pool resolution. Neither the HUD nor previews apply an extra multiplier.

## The approved stance list

`/triangle/stances` is the one list of stances and stance tags (Counter, Sweep, Prepared).
Studio (Customize > Game rules > Stance rules) and the game's own Customize screen edit this list.
The engine keys `include`, `beats`, `neutral`, `icons`, `labels`, `tags`, `tagIcons` and `tagLabels` are derived from it by `StanceListEngineKeys` (`src/model/stanceList.js`) when it is saved.
`tests/stance-list.test.mjs` checks the shipped list derives the shipped keys.

One entry:
- `id` (required): the stance id, or for a tag the tag id.
- `kind` (required): `stance` or `tag`.
- `enabled`: `false` keeps it listed but out of the game (default `true`).
- `name`, `icon`: the word and action sigil it shows.
- `neutral`, `beats`: stance only, the triangle matchups.
- `maneuver`: tag only, the old maneuver id that gives a card the tag.
- `bonusKey`: the row of `fixCoreMechanics.json` `stanceBenefits` that holds its bonus numbers.
- `relatedTags`, `effects`: notes for Studio (card tags that go with it, lines saying what it does).

The fields Studio shows for each setting, with their words, are in `fields.json`.
