# Card tag art gaps

## Baseline and first batch

At dev revision `306976b62d`, 52 distinct statuses drew the generic Prepared mark and glow on 129 Core card faces inspected outside a run. The largest gaps were `starstoneCharge` (34), `vulnerable` (25), `frail` (15), `chill` (4), `insanity` (4), `ward` (4), `shock` (2). Counts describe distinct definitions in the starting profile, including generated cards. In the seeded Herald run described below, 31 statuses use the generic mark on 64 cards. Other run cards omit a status cue entirely.

The first batch uses three independently placed cutouts per status. The entire treatment can occupy the main object position on a Skill or a smaller mark beside another object. The last two columns count rank-one faces in the seeded Herald run.

| Status | Back cutout | Focal cutout | Front cutout | Main | Mark |
| --- | --- | --- | --- | ---: | ---: |
| Starstone Charge | `I.effect.0` | `symbol.stone` | `cue.invulnerability.glow` | 5 | 29 |
| Vulnerable | `cue.entombed.glow` | `cue.precision.glow` | `cue.weak.mark` | 9 | 17 |
| Insanity | `cue.decoy.glow` | `cue.confused.glow` | `cue.confused.mark` | 3 | 1 |
| Ward | `I.effect.0` | `cue.astralArmor.glow` | `cue.astralArmor.mark` | 2 | 2 |
| Shock | `cue.paralysis.glow` | `Z.effect.6` | `Z.effect.6` | 0 | 2 |
| Waxing Moon | `I.effect.0` | `cue.sleep.glow` | `cue.sleep.mark` | 1 | 0 |

At least one of these treatments appears on **69 distinct faces inside the seeded run** and **70 outside a run**. Radiant Spray combines the Starstone Charge crystal and Vulnerable effects. Its two treatments use six cutouts and leave room for its attack and Force identities. Ward uses orbital haze and the Astral Armor glow and mark. After this batch, 27 status identities still draw a generic mark across 42 seeded-run faces. Frail appears most often, on 14 faces. Outside a run, 46 status identities still draw a generic mark across 61 faces.

### Baseline in a Herald run

Rank-one faces rendered with an active run can supply different art tags. A Core Herald run at seed 5 projected explicit `cardTags` onto 267 of 838 definitions, compared with one outside a run. Both paths returned 831 Simple recipes. The resolver treats explicit tags as authoritative, so the presence of a gameplay status effect does not guarantee the card paints it.

| Applied status in the run | Definitions with the effect fact | Generic mark shown | No visible status cue |
| --- | ---: | ---: | ---: |
| Starstone Charge | 34 | 0 | 34 |
| Vulnerable | 27 | 14 | 13 |
| Insanity | 4 | 3 | 1 |
| Ward | 4 | 4 | 0 |
| Shock | 2 | 2 | 0 |
| Waxing Moon | 1 | 0 | 1 |
| Frail | 15 | 15 | 0 |

Starstone Pebble, Star Shower and Waxing Moon had no cue for their signature statuses on those run faces. Radiant Spray showed neither Starstone Charge nor Vulnerable. Ambush also omitted Vulnerable, while Expose (`core.expose`) and Hammer Blow (`core.hammerBlow`) painted its generic mark. The final column records visible output, including slots that may be claimed by other effects.

## Status objects and effects before the first batch

All 79 status identities below occur in effective card tags or in the effect facts consumed by the Simple renderer. “Object” is the reviewed status-symbol cutout eligible to become a skill’s main object. “Effect” is the status-specific mark/glow pair. “Generic shown” counts faces outside a run where the final recipe actually painted the Prepared mark for this status. A zero can mean a stat cue or another higher-priority layer consumed that slot. In the baseline, element and camp chose the full-card background for every status. The new back cutouts occupy the status treatment area and preserve that background.

| Status tag | Cards | Eligible status object | Status effect | Generic shown |
| --- | ---: | --- | --- | ---: |
| `status:starstoneCharge` | 34 | — | — | 34 |
| `status:vulnerable` | 27 | — | — | 25 |
| `status:frail` | 15 | — | — | 15 |
| `status:insanity` | 5 | — | — | 4 |
| `status:chill` | 4 | — | — | 4 |
| `status:ward` | 4 | — | — | 4 |
| `status:shock` | 2 | — | — | 2 |
| `status:dexterity` | 6 | Stat route `dexterity` | — | 1 |
| `status:afterimage` | 1 | — | — | 1 |
| `status:astromancer` | 1 | — | — | 1 |
| `status:azureCoil` | 1 | — | — | 1 |
| `status:base.auto-counter` | 1 | — | — | 1 |
| `status:base.auto-sweep` | 1 | — | — | 1 |
| `status:base.bind` | 1 | `symbol.chain` | — | 1 |
| `status:base.blight` | 1 | `symbol.fang` | — | 1 |
| `status:base.conceal` | 1 | `symbol.orb` | — | 1 |
| `status:base.divine-harm` | 1 | `symbol.orb` | — | 1 |
| `status:base.elemental-weapon` | 1 | `symbol.fist` | — | 1 |
| `status:base.evade` | 1 | — | — | 1 |
| `status:base.extra-shield` | 1 | `symbol.shield` | — | 1 |
| `status:base.extra-weapon` | 1 | `symbol.fist` | — | 1 |
| `status:base.greased` | 1 | `symbol.vial` | — | 1 |
| `status:base.guard-allies` | 1 | `symbol.shield` | — | 1 |
| `status:base.intangible` | 1 | `symbol.smoke` | — | 1 |
| `status:base.many-forms` | 1 | `symbol.ring` | — | 1 |
| `status:base.mirrors` | 1 | `symbol.mask` | — | 1 |
| `status:base.necrotic-healing` | 1 | `symbol.orb` | — | 1 |
| `status:base.persistent-barrier` | 1 | — | — | 1 |
| `status:base.persistent-block` | 1 | `symbol.shield` | — | 1 |
| `status:base.poison` | 1 | `symbol.vial` | — | 1 |
| `status:base.read-intent` | 1 | `symbol.orb` | — | 1 |
| `status:base.reflect` | 1 | `symbol.ring` | — | 1 |
| `status:base.restrained` | 1 | `symbol.chain` | — | 1 |
| `status:base.retain-block` | 1 | `symbol.shield` | — | 1 |
| `status:base.weak` | 1 | `symbol.broken-sword` | — | 1 |
| `status:bulwarkEcho` | 1 | — | — | 1 |
| `status:constellation` | 1 | — | — | 1 |
| `status:deadlyTempo` | 1 | — | — | 1 |
| `status:emberTide` | 1 | — | — | 1 |
| `status:envenom` | 1 | — | — | 1 |
| `status:harbingerOfBlight` | 1 | — | — | 1 |
| `status:ironVow` | 1 | — | — | 1 |
| `status:lifeTithe` | 1 | — | — | 1 |
| `status:moonlitShield` | 1 | — | — | 1 |
| `status:opportunist` | 1 | — | — | 1 |
| `status:rallyingStandard` | 1 | — | — | 1 |
| `status:sanguinePact` | 1 | — | — | 1 |
| `status:stargazer` | 1 | — | — | 1 |
| `status:stigmata` | 1 | — | — | 1 |
| `status:thornHalo` | 1 | — | — | 1 |
| `status:waxingMoon` | 1 | — | — | 1 |
| `status:zealotry` | 1 | — | — | 1 |
| `status:weak` | 58 | Stat route `damage` | `cue.weak` | 0 |
| `status:bleed` | 30 | — | `cue.bleed` | 0 |
| `status:strength` | 20 | `symbol.fist` | `cue.strength` | 0 |
| `status:burn` | 16 | — | `cue.burn` | 0 |
| `status:crimsonBlight` | 15 | — | `cue.crimsonBlight` | 0 |
| `status:prepared` | 13 | — | `cue.prepared` | 0 |
| `status:evade` | 12 | — | `cue.evade` | 0 |
| `status:regen` | 10 | — | `cue.regen` | 0 |
| `status:frost` | 9 | — | `cue.frost` | 0 |
| `status:venom` | 5 | — | `cue.venom` | 0 |
| `status:confused` | 3 | `symbol.spiral` | `cue.confused` | 0 |
| `status:sleep` | 3 | `symbol.moon` | `cue.sleep` | 0 |
| `status:stoneskin` | 3 | — | `cue.stoneskin` | 0 |
| `status:grounded` | 2 | `symbol.stone` | `cue.grounded` | 0 |
| `status:astralArmor` | 1 | — | `cue.astralArmor` | 0 |
| `status:barrier` | 1 | Stat route `poise` | — | 0 |
| `status:communion` | 1 | — | `cue.communion` | 0 |
| `status:decoy` | 1 | `symbol.mask` | `cue.decoy` | 0 |
| `status:entombed` | 1 | — | `cue.entombed` | 0 |
| `status:goreblood` | 1 | Stat route `poise` | — | 0 |
| `status:intelligence` | 1 | Stat route `intelligence` | — | 0 |
| `status:invulnerability` | 1 | `symbol.ring` | `cue.invulnerability` | 0 |
| `status:necroticBlight` | 1 | — | `cue.necroticBlight` | 0 |
| `status:paralysis` | 1 | — | `cue.paralysis` | 0 |
| `status:silenced` | 1 | Stat route `damage` | `cue.silenced` | 0 |
| `status:unbreakable` | 1 | — | `cue.unbreakable` | 0 |
| `status:wisdom` | 1 | Stat route `wisdom` | — | 0 |

A stat route is conditional on the matching effect producing a modifier. All 13 registered stat objects exist. Buff/debuff chevrons share the same palette for their direction. Existing status objects can themselves reuse symbols, and an object row does not guarantee a matching effect.

### Other registered statuses

Core registers 41 additional statuses absent from the outside-run card facts above. Some can arise from combat rules or other sources. They have no counted card-face occurrences in that sweep. All names below use the `status:` prefix.

| Existing presentation route | Status IDs |
| --- | --- |
| Status object only | `base.charm`, `base.foresight`, `base.veil` |
| Mark and glow only | `concealed`, `precision`, `staggered`, `stanceShifted` |
| Mark and glow through an alias | `bleeding` uses Bleed. `chilled` and `frozen` use Frost. |
| Stat route only | `slowed` can select the damage modifier |
| No status-specific object or cue | `base.paralysis`, `base.restrained-burden`, `base.stagger`, `bedrock`, `bleedResist`, `bloodUnction`, `brittle`, `damp`, `dazed`, `fireVulnerable`, `freeze`, `frostExposed`, `frostResist`, `insanityExposed`, `insanityResist`, `knockback`, `madness`, `magicVulnerable`, `multiHit`, `necroticBuildup`, `offBalance`, `prone`, `rallyingStandardUp`, `reach`, `retreat`, `shocked`, `stoneHide`, `thorns`, `thornsFire`, `unbreakableUp` |

## Other tags and layer gaps

The generic override table in `games/ashenspire/content/balanceCardArt.json` only assigns object art to the plain tags `smash` and `sweep`. Neither is a tag on a Core definition. Background, back effect, secondary object and foreground override tables are empty. Simple independently provides stance objects, elemental backgrounds and effects, material cutouts for modifiers, and utility objects for draw, heal and cleanse. Empty override cells alone are insufficient evidence of a visible gap.

The following groups account for all 121 distinct tags in the effective Core definitions at this revision. Counts in parentheses give the number of definitions carrying each tag.

**Camp, stance, weapon delivery and range**. Existing action silhouette, projectile, weapon or camp default. Melee may suppress projectile selection.

`camp:physical` (537), `camp:spell` (298), `maneuver:casting` (219), `maneuver:attack` (203), `maneuver:defend` (122), `delivery:melee` (68), `maneuver:smash` (55), `range:reach` (41), `delivery:projectile` (31), `maneuver:counter` (27), `maneuver:sweep` (14).

**Schools and recognized damage elements**. Elemental background treatment and an eligible elemental cue. School takes precedence over damage.

`school:divine` (47), `school:decay` (44), `school:force` (44), `school:alteration` (33), `school:illusion` (33), `school:fire` (30), `damage:arcane` (26), `damage:decay` (25), `school:frost` (15), `school:lightning` (12), `damage:fire` (10), `damage:psychic` (9), `damage:frost` (5), `school:earth` (5), `damage:sacred` (4), `damage:earth` (3), `damage:lightning` (1).

**Damage without an elemental theme**. These damage tags have no specific object, effect or background in Simple. A separate maneuver or status can supply art.

`damage:piercing` (23), `damage:slashing` (21), `damage:blunt` (20), `damage:poison` (6).

**Themes**. No direct theme-specific Simple object, effect or background.

`theme:astral` (51), `theme:blood` (24), `theme:blight` (11), `theme:oath` (8), `theme:stance` (4).

**Card schools and descriptors**. None of these literal tag IDs has a direct tag-art mapping. Several have a separately authored fx: counterpart for combat presentation.

`ritual` (66), `blade` (50), `starstone` (49), `guard` (44), `guile` (24), `flourish` (21), `blood` (15), `pierce` (13), `oath` (12), `heavy` (11), `ranged` (10), `venom` (7), `ash` (4), `blight` (4), `extractable` (3), `finesse` (1), `gorefire` (1), `pullRetreat` (1), `retreat` (1), `target` (1).

**Technique and counter conditions**. No direct layer for these literal IDs. The separate maneuver selects the weapon or shield.

`technique:flourish` (16), `counter:spell` (11), `counter:melee` (7), `technique:heavy` (6), `technique:counter` (4), `technique:cleave` (3), `counter:ranged` (2).

**Sources, targeting, tradition, range and traits**. No dedicated art for these literal IDs. Melee range normally keeps the default weapon. Targeting and tradition may coexist with visual tags.

`source:spell` (192), `tradition:arcane` (172), `tradition:divine` (158), `source:weapon` (105), `trait:reaction` (50), `targeting:single` (44), `range:melee` (27), `targeting:area` (23), `delivery:area` (15), `targeting.enemy` (6), `targeting.allEnemies` (5), `source:unarmed` (4), `targeting.self` (4), `trait:grounded` (1).

**Progression and lifecycle**. Metadata without direct tag-specific artwork.

`rank.cantrip` (31), `lifecycle.exhaust` (14), `cost.manaOnly` (9).

**Individual ability identities**. Each occurs on one card. No tag-specific object, effect or background. The card can receive layers through its other facts.

`ability:ash-opener` (1), `ability:blight-seed` (1), `ability:blood-censer` (1), `ability:bloodstep` (1), `ability:bone-chorus` (1), `ability:carrion-finish` (1), `ability:cinder-orbit` (1), `ability:comet-mark` (1), `ability:constellation` (1), `ability:crimson-reprisal` (1), `ability:crooked-guard` (1), `ability:dawn-rite` (1), `ability:discard-weave` (1), `ability:eclipse-window` (1), `ability:ember-crown` (1), `ability:ember-tithe` (1), `ability:exposed-flank` (1), `ability:forgewake` (1), `ability:funeral-guard` (1), `ability:gravity-snare` (1), `ability:guarded-strike` (1), `ability:hammerfall` (1), `ability:last-stand` (1), `ability:lunar-guard` (1), `ability:mana-weave` (1), `ability:mercy-ash` (1), `ability:nightglass` (1), `ability:paired-strikes` (1), `ability:pilgrim-shelter` (1), `ability:requiem-brand` (1), `ability:rime-mirror` (1), `ability:scarred-rite` (1), `ability:searing-edge` (1), `ability:sleight-hand` (1), `ability:smoke-edge` (1), `ability:tether-cut` (1), `ability:trapdoor` (1), `ability:war-tempo` (1), `ability:warded-casting` (1), `ability:wide-cleave` (1).

**Keywords**. `exhaust` (87), `retain` (31), `ethereal` (11), `unplayable` (6), `innate` (1). These are eligible to match `keyword:` overrides. No keyword-specific object, effect or background is configured. Draw/retain operations can still select the draw object.

**Presentation and classification**. The card association table has 144 distinct IDs on 324 authored card IDs. The following IDs are present there but absent from the 121 effective definition tags listed above. `classification.attack`, `classification.curse`, `classification.power`, `classification.skill`, `classification.statusCard`, `fx:arcane`, `fx:ash`, `fx:barrier`, `fx:bind`, `fx:blade`, `fx:blight`, `fx:blood`, `fx:bulwark`, `fx:dodge`, `fx:flourish`, `fx:frost`, `fx:gorefire`, `fx:guard`, `fx:guile`, `fx:heal`, `fx:heavy`, `fx:magic`, `fx:oath`, `fx:pierce`, `fx:ranged`, `fx:riposte`, `fx:ritual`, `fx:shield`, `fx:starstone`, `fx:utility`, `fx:venom`, `fx:ward`. The reviewed library already maps all registered presentation `fx:` identities except `fx:heal` and `fx:cleanse`, which use utility art. For example, `fx:starstone` maps to `symbol.orb`. An existing presentation mapping does not give the distinct `status:starstoneCharge` cue this art.

## Audit method

Resolve the default Core profile with `resolveGameProfile()`, `applyGameProfileToContent`, `createRegistries` and `bindGameProfileRegistries`. Enumerate `registries.cards.all()` and inspect `proceduralDefinitionArt(def, {registries})` for the starting definitions. Verify the displayed fallback counts independently through `playingCardDefinition(registries, {cardId, rank: 1})` followed by `playingCardArt` in Simple mode, with no equipment or run-state overrides. In this outside-run baseline, Starstone Pebble and Star Shower show the generic Starstone Charge cue. Ambush shows the generic Vulnerable cue. Radiant Spray shows both. The projected card faces and direct registry check produced the same fallback counts. Compare `CardEffectArtFacts`, the sprite IDs and asset IDs actually emitted, `reviewedCardArtCatalog.records`, `effectLayers`, and `proceduralModifiers`. Read card-family rows in `games/ashenspire/content/tagging.csv` separately to account for authored presentation IDs.

Core contains 838 definitions, of which 831 resolve to procedural art. The other 7 are `wound`, `dazed`, `slimed`, `guilt`, `base.stagger-status-card`, `base.paralysis-status-card`, `base.restrained-status-card`. The unprofiled content bundle is smaller. Temporary combat modifications, other game profiles, Reviewed mode and Legacy illustrations are outside these counts. The seeded-run comparison uses the same registry and art resolver, passing its run to `playingCardDefinition`.

To reproduce the baseline fallback counts, run this from the repository root at `306976b62d` in PowerShell.

```powershell
@'
import { contentBundle } from './src/content/index.js';
import { createRegistries } from './src/model/registries.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from './src/model/gameProfile.js';
import { playingCardDefinition } from './src/model/playingCard.js';
import { playingCardArt } from './src/ui/cardArtwork.js';

const profile = resolveGameProfile();
const content = applyGameProfileToContent(contentBundle, profile);
const registries = bindGameProfileRegistries(createRegistries(content), profile);
// For the seeded-run comparison, set inRun to true.
const inRun = false;
const { createRunState } = await import('./src/model/state.js');
const rules = inRun ? createRunState({
  registries, seed: 5, classId: 'herald',
  profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
}) : null;
const counts = new Map();
const cardsWithFallback = new Set();
for (const { id } of registries.cards.all()) {
  const ref = { cardId: id, rank: 1 };
  const definition = playingCardDefinition(registries, ref, { rules });
  const artwork = playingCardArt(ref, { definition, registries, style: 'simple' });
  for (const sprite of artwork?.componentArt?.sprites ?? []) {
    if (sprite.assetId !== 'cue.prepared.mark') continue;
    const match = /^status-(.+)-mark$/.exec(sprite.id);
    if (!match || match[1] === 'prepared') continue;
    cardsWithFallback.add(id);
    counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  }
}
console.table([...counts].sort((a, b) => b[1] - a[1]));
console.log(counts.size, 'statuses on', cardsWithFallback.size, 'cards');
'@ | node --input-type=module -
```
