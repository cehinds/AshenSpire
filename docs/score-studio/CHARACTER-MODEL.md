# Character model: one shape for players and enemies

Owner decisions, 2026-12-05:

- "enemy moves should be cards".
- "enemies should be my player characters just with the enemy flag checked. they should have load
  outs and cards and equipment".
- Any character can be "hard coded or built like player characters".
- "Character > class > loadout > relics, equipment, decks > cards", with Character cards and Class
  cards in Studio like Loadouts and Decks.
- "try to build most of these new functionality in the tool, and if the tool doesn't have the
  infrastructure to add this components fix the infrastructure".
- "structure it so that If I want to add more components, I can easily do so ... flexible enough
  that I can use it for other games in the future".

Standing rules still hold: every tunable is JSON edited in Score Studio, SPEC.md governs mechanics,
and the 2026-11-27 simple-combat direction stands (poise off, one enemy action a turn, four stances,
one-effect cards, old mechanics behind flags).

The task list is in [COVERAGE-PLAN.md](COVERAGE-PLAN.md) (Phase 0 and Phase 1).

## 1. The rule: engine is generic, the game is data

The repo already splits `engine/` (generic) from `games/ashenspire/` (one game package).
This design makes that split the rule.

| Layer | Holds | Never holds |
| --- | --- | --- |
| `engine/` core (kernel, runtime, foundation) | Generic code: load a game manifest, resolve modules, run combat over records, check schemas | AshenSpire kind names, class ids, card ids, tiers |
| `engine/modules/<id>/` | One mechanic: its code contract, settings schema, neutral defaults | Game-specific instances (today `minion`, `elite`, `boss` in `enemies/module.json`) |
| `tools/score-studio/` | Generic editor: kind registry reader, gallery, explorer, inspector, form kit, save | Game kinds, sections, class lists, storage keys named `ashenspire` |
| `games/ashenspire/` | The game: manifest, record kinds, hierarchy, sections, field sets, module choice and settings, packs, UI screens, a Studio adapter | Nothing generic |

So the hierarchy Character > Class > Loadout > Relics, Equipment, Decks > Cards is AshenSpire's
configuration of a generic "kinds and containment" model. It is not hard-wired anywhere.

## 2. Generic building blocks (engine and Studio)

Three data files describe any game's records. Studio and the engine read them; neither names a kind.

### 2.1 Record kind

One file per kind, `games/<game>/studio/kinds/<kind>.json`.

| Field | Meaning |
| --- | --- |
| `id`, `labelKey`, `pluralKey` | The kind's id and its words in the game's text table |
| `source` | Where records live: `file` + `each` (a list in one file), `folder` (one file per record), or `pattern` (`act*Enemies.json`); `keyField`; `codec` (`json`, `csv`, `sheet`) |
| `build` | Optional rebuild to run after a save (for example `tools/enemy-sheets.mjs --write`) |
| `fields` | Field sets from the form kit (`$include` of `fieldSets/*.json`) |
| `sections` | Inspector sections in order: id, label key, field set or a named section renderer |
| `tile` | Gallery tile: `face` (`card`, `box`), art field, title field, fact lines, badge field |
| `explorer` | Folder name and the tree path the Solution Explorer shows it under |
| `template` | The starting record for New |
| `actions` | Extra tile and menu commands, each a generic action id plus arguments |

Adding a component means adding a kind file, a field, or a section. No code.

### 2.2 Containment rules

One file, `games/<game>/studio/hierarchy.json`. Each rule says which kind holds which.

| Field | Meaning |
| --- | --- |
| `parent`, `child` | Kind ids |
| `field` | The parent field that holds the links |
| `min`, `max` | How many children (for example a Character holds 1 or more Classes) |
| `ordered` | Whether order matters (a scripted deck's order does) |
| `entry` | Extra fields on each link (copies, weight, slot) as a field set |
| `inherit` | Optional: a child reads defaults from its parent (a Loadout's class from its Class) |

Re-parenting is editing one rule. The Explorer tree, the Inspector's "contains" lists and the
build validator all read this file.

### 2.3 Mechanics modules

Unchanged in shape: `engine/modules/<id>/module.json`, `settings.schema.json`, `defaults.json`.
A game picks modules and sets values in `games/<game>/game.json` and its bundle.
Enable, disable or replace a module is a Studio edit of that choice (the Modules pane, Phase 0).
A module that needs game instances (tiers, classes) reads them from game data, not its manifest.

## 3. AshenSpire's configuration of the model

### 3.1 The hierarchy

```
Character ─┬─ Class (1..n) ─── Subclass (0..n, a Class with a parent)
           └─ Loadout (1..n, one active) ─┬─ Relics (0..n)
                                          ├─ Equipment (by slot)
                                          └─ Decks (1..n) ─── Cards (entries with copies)
```

A Class also offers Loadouts (its kits) and a card pool. A Character's Loadout must suit one of
its Classes (`inherit`: class from the Class).

### 3.2 What each record holds and where it lives

One authority per value. "Today" is where the value lives now; "Model" is where it lives after
Phase 1. Generated files stay generated.

| Kind | Fields | Today | Model authority |
| --- | --- | --- | --- |
| Character | `id`, `name`, art (`presentation`), `enemy` flag, `mode` (`scripted` or `built`), `tier`, `attributes`, `attributePriority`, `level` or `levelProfile`, `classes`, `loadouts`, `activeLoadout`, enemy block (weaknesses, range, arcane exposure), `script` (scripted), `ai` profile id (built) | Enemies: `packs/core/enemies/<id>.json` sheets compiled into `characters.json`; players: hand-kept rows in `characters.json`; HP ranges and moves in `content/source/act*Enemies.json` | `packs/core/characters/<id>.json`, one sheet per character, players included. `characters.json` becomes fully generated |
| Class | `id`, `name`, glyph, tint, description, `parent` (subclass), base HP tag rule, card pool, signature, ability and special cards, starting relic, kit relic, offered Loadouts, class tree nodes | `content/source/classes.json`; `class.*` tag rules; `cardPools.json` `byClass`; `starterDeck.json` `classSpecials`; `classTree.csv`; subclasses in JS (`src/model/subclassCardGenerator.js` `definitions`) | `content/source/classes.json` (subclasses as entries with `parent`). The JS subclass table moves here |
| Loadout | `id`, `name`, `classId`, `relics`, `equipment` (slot to item), `decks`, `deployMode` | Player kits: `startingKits.csv` (hands) and `classes.json` (relics); player defaults: `characters.json` `defaultGear` and `defaultRelics`; enemies: sheet `equipment` and `relics`; Studio: `studioLoadouts.json` (class and item keys only) | `content/source/studioLoadouts.json`, extended. Kits and defaults become Loadout records |
| Deck | `id`, `name`, `classId`, `entries` (card or pool, copies, and for scripts `weight`, `maxConsecutive`, `locked`), `reserve`, `order` (`shuffle`, `sequence`, `weighted`) | Players: `characters.json` `defaultDeck`, `starterDeck.json`; enemies: sheet `deck`, `reserve` and `ai` hints; Studio: `studioDecks.json` custom decks | `content/source/studioDecks.json`, extended. Enemy decks become Deck records the sheet links |
| Card | Unchanged card fields | `packs/core/cards.json`, `packs/base-cards/cards.json`, `packs/core/enemyCards.json` (323 enemy cards), Studio custom cards | Unchanged. Enemy cards stay in `enemyCards.json`; the Card kind's `source` lists all four |
| Relic, Equipment | Unchanged | `relics.json`, `enemyRelics.json`, `gear.json` and the equipment CSVs | Unchanged; they become kinds so Loadouts pick them |

### 3.3 How today's records map

| Today | Becomes |
| --- | --- |
| A player class row (`classes.json`) | A Class record |
| A player row in `characters.json` (Reaver, Starseer, Rogue, Herald) | A Character (enemy off, mode built) with one Class and one Loadout |
| A starting kit (`startingKits.csv` row) | A Loadout the Class offers |
| A Studio loadout | A Loadout (gains relics and decks) |
| A Studio custom deck | A Deck |
| An enemy sheet | A Character (enemy on, mode scripted), its deck a Deck record, its gear and relics a Loadout |
| An enemy move in `act*Enemies.json` (237 moves on 65 enemies) | A card in `enemyCards.json` plus a deck entry carrying `weight`, `maxConsecutive`, `locked` |
| A sheet `ai` hint (`aiWeight`, `maxConsecutive`, `costSource`, `legacyMove`) | Deck entry fields; `legacyMove` only during migration |
| An enemy `firstMove`, `phases`, `startStatuses` | The Character's `script` block (opening card, phase rules) |
