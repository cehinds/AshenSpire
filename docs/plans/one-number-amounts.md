# One number per card: Core multipliers to 1

Owner, 2026-11-29: "it should just be the one number. It says 4, then the game
profile multiplier should just be 1, so still 4, and then remain 4." Change all
five Core multipliers to 1.

Status: **plan, waiting on three owner decisions** (end of file). No data
changed yet.

## Today

`games/ashenspire/bundles/core/bundle.json` `effects.settings`:

| Setting | Core | Scales |
|---|---|---|
| `baseDamageMultiplier` | 0.5 | card and enemy base damage, rounded up |
| `physicalDamageMultiplier` | 0.7 | the physical share of a hit |
| `playerDamageMultiplier` | 0.7 | every player hit |
| `enemyDamageMultiplier` | 0.7 | every enemy hit |
| `blockGainMultiplier` | 0.49 | Block gained, both sides |

They come from the owner retunes of 2026-11-17 ("base damage halved") and
2026-11-18 ("damage, Block and enemy HP cut 30%", "physical cut"), SPEC.md
lines 2793-2794. They were built as multipliers instead of rewriting each card,
so a card file holds a number the game never shows (Arcane Strike: 17 in the
file, 4 or 5 on screen). Score Studio hides this by searching for the authored
number that prints what you type.

## The change

1. Set the five settings to **1** in the Core bundle. Keep the keys: the card
   face turns attribute bonuses off when `baseDamageMultiplier` is missing
   (`src/model/playingCard.js:534`).
2. Rewrite every Core number to what it prints today on a bare hit:
   - Core cards, `games/ashenspire/packs/core/cards.json`: 64 damage and 26
     Block amounts, and their upgrades (56 and 16).
   - The 19 shared cards and the base-card pack, as pack overrides so the
     legacy class pools (which run at 1 already) do not change.
   - Enemy damage and Block: `packs/core/enemyCards.json`, and the live move
     tables (`content/source/act{1,2,3}Enemies.json`: about 150 damage and
     55 Block values), plus `enemyLevelCards.json` (regenerated).
3. Rescale the attribute weights the multipliers also shrank:
   `strengthDamageWeight`, `magicStatWeight` and `dexterityBlockWeight`
   (all 1 today), so STR, INT and DEX bonuses stay about the same size.
4. Score Studio: the amount box stores what you type. The inverse search
   becomes the identity; remove it.
5. SPEC.md: replace the 2026-11-17 and 2026-11-18 multiplier rules with "the
   number on the card is the number it deals", and fix the two contradictions
   the survey found (Block 0.7 vs 0.49; "Block faces show the authored number").
6. Tests: tests that pin the 0.5/0.7/0.49 stages, or hardcode numbers "authored
   at twice", are rewritten or switched off in `tests/registry.json` with a
   reason, per docs/DATA-DRIVEN-TESTS.md. Regenerate with `jev regen`;
   refresh `docs/BALANCE.md`.
7. Before/after report: a script prints every card and enemy move's number
   before and after at STR/INT/DEX 0 and at a mid-run level, and the PR lists
   every value that moves.

## What cannot stay exactly the same

- **Rounding.** Today base damage rounds up, then the chain keeps full
  precision and floors once. A baked integer floors at a different point, so
  some hits move by 1 at some attribute levels or under Attack stance.
- **Tiny physical cards collapse.** Today authored physical damage 1 to 8 all
  print 1. Baked, they are all 1 in the file. That is what they deal now; the
  file just stops pretending they differ.
- **Weapon-dependent cards (owner chose the physical cut = 1).** 26 Core
  physical cards are untyped: physical with a sword or bare hands, 30% magic
  with a staff or sceptre. Their baked number is the sword number; with the
  physical cut gone, a staff or sceptre holder deals the same as a sword holder
  (today slightly more).
- **Attribute weights.** STR mostly feeds physical hits (×0.49 today), INT magic
  hits (×0.7), DEX Block (×0.49). One weight per attribute keeps each close, not
  exact.

## Owner decisions needed

1. Accept the drifts above (±1 on some hits, attributes close but not exact)?
2. Runs in progress at the switch: let them end (A), or keep them playable (B)?
   B means moving Core's enemy numbers out of the live move tables into the
   pinned Core pack first, so a saved run keeps its old numbers. That is a
   bigger change.
3. Are the non-Core (legacy) game profiles still used? If not, the shared card
   and enemy files can be rewritten in place instead of overridden.
