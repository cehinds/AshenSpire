# Starseer balance, measured (2026-11-28)

The playtest on 0.7.5.177 raised 7 balance claims. This report measures each one on
`dev` 0.7.5.213 (the Core default game profile, the one the game plays). No game value was
changed.

## Top 3 findings

1. **Act 1 is a walkover for Starseer.** The bot won 40 of 40 runs, at 1.4 turns per fight.
   88% of first fights cost 0 HP. The cause is the starter **Arcane Bolt** (authored 37,
   face 16, 21 on a blunt-weak enemy), which one-shots most Act 1 enemies (5 to 14 HP) for
   1 Mana and 0 Energy.
2. **The gap is the starters, not the rewards.** Arcane Strike is authored 17 (face 9, 11 on the
   playtest enemy), while common reward attacks are authored 2 to 4 (face 2 to 5). The starter
   sits 4 to 8 times above the common budget.
3. **XP is held back by the floor curve, by design.** Floors 1 and 2 pay 0 to 3 XP against
   200 for level 2, but Act 1 still ends at level 2.7 on average, inside the owner's 2 to 3 band.
   It feels slow because the XP comes late in the act, not because the act pays too little.

Already fixed on `dev` since 0.7.5.177 (commit `eec11712e7`): Defend's 0 Block, most
off-class shop gear, and part of the map branching.

## How it was measured

- `node tools/coresim.mjs --class starseer --runs 40 --policy greedy` plays Act 1 through the
  real Core combat path. Rogue and Herald ran for comparison. Reaver crashes coresim
  (seed 1105, "Chosen discard requires a resolving card"), so it is left out.
- A probe on the live registries (`loadProfile()` from coresim) read the starter deck, each
  card's face value from `previewCard` against `loneSoldier` (the playtest enemy), 300 combat
  reward offers, 200 shop stocks, 200 Act 1 maps, and the XP each fight pays.
- `node tools/level-pace-sim.mjs 200` gave the level at the end of each act.
- `tools/runsim.mjs` and `tools/measure-classes.mjs` play the older content bundle, not the
  Core profile. They put Starseer at 0 of 40, which does not describe the game a player sees,
  so those numbers are not used.

Starseer at the start: 46 HP, 4 Energy, 4 Stamina, 2 Mana. Energy and Stamina refill each
turn. **Mana does not:** after one cast it stayed at 1 on turn 2.

| Class (Core, greedy bot) | Act 1 wins | Turns per fight | HP entering the boss |
|---|---|---|---|
| Starseer | 40 / 40 | 1.43 | 91% |
| Rogue | 39 / 40 | 2.22 | 83% |
| Herald | 19 / 40 | 2.88 | 72% |

## The 7 claims

### 1. Early fights are too easy: confirmed

- **Measured:** HP lost in fight 1 averaged 0.65, in fight 2 0.15 (0 HP in 88% and 90% of
  runs). In fight 3 it was 1.1.
- **Cause:** the starting deck (4 Ward, 1 Arcane Bolt, 1 Mana Rite, 4 Arcane Strike). Arcane Bolt
  deals 16 to 21 for 1 Mana and kills most Act 1 enemies. Ward gives 11 Block for 1 Mana.
  Lone Soldier has 14 HP, and Pack Hunt has 7, 7 and 5.
- **Controls:**
  - `games/ashenspire/packs/core/cards.json`: `custom.copy_mwx6hh79` (Arcane Bolt)
    `effects[0].amount` = 37, mirrored in `games/ashenspire/content/studioDecks.json`.
  - `games/ashenspire/packs/core/starterDeck.json`: `classDecks.starseer`.
- **Options:**
  - A. Arcane Bolt 37 to 20 (face about 9 to 11, the same as Arcane Strike). It still wins
    a fight, but no longer in 1 card. Expect about 2 turns per fight, like Rogue.
  - B. Keep 37 and give it an Energy cost of 1 in `resourceVariants.json`. It keeps the big hit
    but loses a card play the turn it is cast.

### 2. Reward cards deal 1 to 3 against the starters' 11: confirmed, cause is the starter

Face values against Lone Soldier (after the Core damage scales):

| Card | Authored | Face | Source |
|---|---|---|---|
| Arcane Strike (starter) | 17 | 9 (11 on target) | starter |
| Arcane Bolt (starter) | 37 | 16 (21 on target) | starter |
| Jolt | 4 | 5 | reward |
| Spark, Storm Lash, Frost Nip, Rime Bite, Ember Flick | 2 to 3 | 4 | reward |
| Gash, Flick (physical) | 3 | 2 | Rogue list now |

- The Core bundle halves base damage and takes 0.7 off the player's side
  (`games/ashenspire/bundles/core/bundle.json`: `baseDamageMultiplier` 0.5,
  `playerDamageMultiplier` 0.7, `physicalDamageMultiplier` 0.7), so authored 2 to 4 scales to
  about 1. Flat attribute and stance adds (about +3) bring the face to 2 to 5.
- On `dev`, Gash and Flick are no longer in the Starseer list. Jolt and Storm Lash still are.
- **Controls:** `games/ashenspire/packs/core/cards.json` (each card's `effects[].amount`);
  `games/ashenspire/packs/core/rewards.json`: `classPools.cardLists.starseer`.
- **Options:**
  - A. Bring the starters down to the common budget: Arcane Strike 17 to 8 (face about 5).
    Rewards then become side grades, and fights get longer (also helps claim 1).
  - B. Raise common Starseer attack rewards to authored 8 to 10 (face about 6 to 7). Rewards
    matter, but Act 1 gets easier still unless option 1A is taken too.

### 3. A reward Defend reads "Gain 0 Block": fixed on `dev`

- At 0.7.5.177, `core.defend` had block `amount` 0. Commit `eec11712e7` set it to 10, and the face
  now reads 10 Block for Starseer.
- Not traced: Ashen Shell (authored 14) shows 7 and Cinder Ward (authored 5) shows 2, while
  Defend shows its full 10. Worth a look by whoever owns block scaling.
- **Controls:** `games/ashenspire/packs/core/cards.json`: `core.defend.effects[0].amount`.

### 4. XP is slow, 3 of 200 after two fights: confirmed, by design

XP for a won fight in Act 1 (12 floors), by floor:

| Encounter | Floor 1 | 2 | 3 | 6 | 10 | Boss floor |
|---|---|---|---|---|---|---|
| Lone Soldier | 0 | 1 | 2 | 9 | 23 | 32 |
| Patrol | 0 | 2 | 4 | 16 | 40 | 56 |
| Pack Hunt | 0 | 3 | 6 | 23 | 58 | 81 |

- Level 2 costs 200, then 300, 450, 680.
- The fight curve multiplies each fight by `2.7 × (floor / 12)^1.8`, so floor 1 pays about 1% of a
  boss-floor fight.
- At the end of each act (level-pace-sim, typical route), the mean level is 2.7 after Act 1,
  5.1 after Act 2 and 7.1 after Act 3. That is inside the owner's bands of 2 to 3, 4 to 6 and 6 to 8.
- **Controls:**
  - `games/ashenspire/content/balanceXp.json`: `fightCurve.scale` 2.7 and `fightCurve.floorExponent` 1.8.
  - `games/ashenspire/content/balanceCore.json`: `level.xp.base` 200 and `level.xp.growth` 1.5.
- **Options:**
  - A. `floorExponent` 1.8 to 1.0 and `scale` 2.7 to 2.0. The act pays the same total (sum of the
    curve 12.95 against 13.0), but floor 1 pays about 5 times more and floor 2 about 3 times
    more (two early fights
    give about 6 to 11 XP).
  - B. Keep the curve and `level.xp.base` 200 to 150. Level 2 comes about 1 fight sooner, but
    Act 1 ends near level 3.3, above the band.
- Tool gap: coresim does not pass the fight's floor to the XP award, so it under-pays XP
  (1.02 levels in Act 1 in coresim, against about 1.7 on the live curve in level-pace-sim).

### 5. Mana Rite costs 2 to restore 1 Mana: confirmed, and it is a net loss

- **Measured:** Mana Rite costs 2 Energy and 2 Stamina, half of the turn, and gives 1 Mana.
  Mana does not refill each turn, so the fight's Mana is 2 plus whatever Rite adds.
- 1 Mana buys one Arcane Bolt (16) or one Ward (11 Block). The same 2 Energy spent on 2 Arcane
  Strikes deals 18 now. Rite trades 18 damage now for 16 later.
- **Controls:**
  - `games/ashenspire/packs/core/cards.json`: `core.arcaneSiphon` (`cost` 2,
    `effects[0].amount` 1).
  - `games/ashenspire/packs/core/resourceVariants.json`: `core.arcaneSiphon` (`sp`: `cost` 2,
    `staminaCost` 2).
- **Options:**
  - A. Cost 1 Energy and 1 Stamina for 1 Mana. Then it is worth playing when a Bolt is in hand.
  - B. Keep the cost, restore 2 Mana. It becomes a set-up turn for two big casts.

### 6. Shops sell off-class gear: mostly fixed on `dev`, 2 leaks left

- `eec11712e7` added `shops.json` `classFilter` (weapons, combat cards) and `rewards.json`
  `classPools` with `restrictWeaponsToClassTheme`.
- Across 200 Starseer shops on `dev`, every weapon was caster gear (staves, sceptres, a grimoire,
  talismans). Bearded Axe and Strike and Settle appeared 0 times.
- **Leak 1:** the Herald weapon arts Withering Touch and Flagellation each appear in 13% of
  shops. `classFilter` has no `weaponArts` key.
- **Leak 2:** Blight Touch (a rare Herald card) is in the Starseer starting deck, which comes
  from the starting weapon art rather than `classDecks.starseer`.
- **Controls:** `games/ashenspire/packs/core/shops.json`: `classFilter`;
  `games/ashenspire/packs/core/starterDeck.json`: `weaponArtRank`.
- **Options:**
  - A. Add `classFilter.weaponArts`. This needs a small code change: the filter reads only
    `weapons` and `combatCards` today.
  - B. Take the 2 Herald arts out of the arts a Starseer can be offered, as a config list.

### 7. The map has few branches: partly fixed, still narrow mid-act

- `eec11712e7` changed `routes.json`: `branchColumns` 3 to 4, `forkPercent` 70 to 85, and the
  new `openingBranchWidthPercent` 85.
- 200 Act 1 maps on `dev` have 12 floors. Floors 3 to 9 hold about 5.8 nodes each.
  Each node offers 1.7 next nodes on average, and **41% offer only 1**.
- Floors 10 and 11 always offer 1 (the funnel to the boss).
- **Controls:** `games/ashenspire/packs/core/routes.json`: `forkPercent`, `branchColumns`,
  `crossLinkPercent` (already 100), `narrowPercent` (0).
- **Options:**
  - A. `forkPercent` 85 to 100. Expect fewer single-exit nodes, though some will stay where
    columns meet the edge.
  - B. `branchColumns` 4 to 5. This makes the map wider and gives more choices per floor, at
    the cost of a longer screen on a phone.

## Follow-ups outside this report

- coresim crashes for Reaver (seed 1105).
- coresim pays XP without the floor curve.
- runsim and measure-classes do not run the Core profile.
