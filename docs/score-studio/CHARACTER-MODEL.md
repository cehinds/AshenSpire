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

The task list is in [COVERAGE-PLAN.md](COVERAGE-PLAN.md) (Phase 0 and Phase 1). Behaviour any record
carries (triggers, conditions, expressions) is [RULE-BUILDER.md](RULE-BUILDER.md).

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
| `min`, `max` | How many children (for example a Character holds 1 or more Classes); checked with the deck rules model already in Studio (per record and as defaults, warnings, Errors-row jump) |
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
| Character | `id`, `name`, art (`presentation`), `enemy` flag, `mode` (`scripted` or `built`), `tier`, `attributes`, `attributePriority`, `level` or `levelProfile`, `classes`, `loadouts`, `activeLoadout`, enemy block (weaknesses, range, arcane exposure), `script` (scripted), `ai` profile id (built) | Enemies: `packs/core/enemies/<id>.json` sheets compiled into `characters.json`; players: hand-kept rows in `characters.json`; HP ranges and moves in `games/ashenspire/content/act*Enemies.json` | `packs/core/characters/<id>.json`, one sheet per character, players included. `characters.json` becomes fully generated |
| Class | `id`, `name`, glyph, tint, description, `parent` (subclass), base HP tag rule, card pool, signature, ability and special cards, starting relic, kit relic, offered Loadouts, class tree nodes | `games/ashenspire/content/classes.json`; `class.*` tag rules; `cardPools.json` `byClass`; `starterDeck.json` `classSpecials`; `classTree.csv`; subclasses in JS (`src/model/subclassCardGenerator.js` `definitions`) | `games/ashenspire/content/classes.json` (subclasses as entries with `parent`). The JS subclass table moves here |
| Loadout | `id`, `name`, `classId`, `relics`, `equipment` (slot to item), `decks`, `deployMode` | Player kits: `startingKits.csv` (hands) and `classes.json` (relics); player defaults: `characters.json` `defaultGear` and `defaultRelics`; enemies: sheet `equipment` and `relics`; Studio: `studioLoadouts.json` (class and item keys only) | `games/ashenspire/content/studioLoadouts.json`, extended. Kits and defaults become Loadout records |
| Deck | `id`, `name`, `classId`, `entries` (card or pool, copies, and for scripts `weight`, `maxConsecutive`, `locked`), `reserve`, `order` (`shuffle`, `sequence`, `weighted`) | Players: `characters.json` `defaultDeck`, `starterDeck.json`; enemies: sheet `deck`, `reserve` and `ai` hints; Studio: `studioDecks.json` custom decks | `games/ashenspire/content/studioDecks.json`, extended. Enemy decks become Deck records the sheet links |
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
| A sheet `ai` hint (`aiWeight`, `maxConsecutive`, `costSource`, `legacyMove`) | Deck entry fields; `legacyMove` stays only as the projection's link to the old move id until CM14 |
| An enemy `firstMove`, `phases`, `startStatuses` | The Character's `script` block (opening card, phase rules) |

## 4. Two modes: scripted and built

Every character plays cards. The `mode` field only decides how the next card is chosen.
A player character is a built character whose choices come from the player, not the AI.

### 4.1 Scripted mode (today's enemies, as cards)

The character's active Deck is its script. Nothing is drawn: every unlocked entry is a candidate
each turn, so "enemy moves are cards" holds with no change in behaviour.

| Today's move rule | Scripted-mode data |
| --- | --- |
| `moves.<id>` (intent, damage, hits, block, effects, sp, delay, counterDamage, reaction) | A card: type and `maneuver:` tag give the intent; `damage` with `hits`, `block`, other effects; `staminaCost`; `delay`; the reaction tag |
| `weight`, `retreatWeight` | Deck entry `weight`, `retreatWeight` |
| `maxConsecutive` | Deck entry `maxConsecutive` (the repeat cap reads card plays) |
| `locked` | Deck entry `locked: true`, or the card sits in `reserve` |
| `firstMove` | `script.opening` (a card id) |
| `phases` (trigger, effects, `unlockMoves`) | `script.phases`: trigger, effects, `unlock` (card ids) |
| `rangeClosingMove`, `rangeRetreatMove`, `startingRange` | The character's range block, naming cards |
| Weighted pick on the `enemyAI` stream | Policy `weighted` (the same code path, same draws) |

`Deck.order` picks the policy: `weighted` (today), `sequence` (play entries in order, then loop) or
`shuffle` (built mode). A Studio user switches a script from weighted to a fixed order by changing
one field.

### 4.2 Built mode

The character fights like the player: its active Loadout's decks shuffle into a draw pile, it draws
to its hand size, pays SP and MP from its pools, discards and reshuffles. Gear and relics apply
through the same modifier path as the player's.

The AI picks plays with one rule set, a policy named `scored`:

1. Candidates are the cards in hand it can pay for now (SP, MP, range surcharge).
2. Each candidate's score is its base weight (deck entry `weight`, else the policy's
   `kindWeights` row for its maneuver) times every bias that applies:
   - `lowHpDefendBias` on block cards and `lowHpHealBias` on heal cards while HP is below
     `lowHpThreshold`;
   - `smashIntoBlockBias` on smash cards while the target has Block;
   - `stanceBias` rows keyed by the target's shown stance (default 1, so off).
3. `respectMaxConsecutive` drops a card whose repeat cap is reached, unless nothing else is left.
4. It picks by weight on the `enemyAI` stream, then repeats while `turnActions` allows
   (`single` in the simple-combat direction: one card a turn; `spPool`: until the pool is spent).
5. The picked cards are the committed plan and show as intents (SPEC §4.6b unchanged).

Where the knobs live: `engine/modules/enemies/defaults.json` `ai` becomes `ai.profiles`, one
profile per policy, with neutral module defaults. The game sets its values in
`games/ashenspire/bundles/core/bundle.json`. A character names its profile in `ai`. Every knob has a
`settings.schema.json` entry, so the Modules pane draws it with no code.

The unread keys today (`lowHpThreshold`, `lowHpDefendBias`, `lowHpHealBias`, `smashIntoBlockBias`)
are wired into both policies. Core sets them to 1 for scripted characters, so every current fight
stays byte-identical. A multiply by 1 changes no number and draws no extra random value.

## 5. Engine changes

Each step keeps output identical. Only CM11b (built mode, inside step 6) may change behaviour.

| Step | Change | Files | Engine reviewer |
| --- | --- | --- | --- |
| 1 | Card projection: build each enemy's `def.moves` from its deck cards and entries, so `combat.js` runs unchanged | `src/model/enemyProjection.js`, `src/model/enemyMoveSources.js`, `engine/kernel/gameConfig.js` | Yes |
| 2 | One combatant factory: `CreateCombatant(character, side, context)` replaces `createPlayerCombatEntity` and `createEnemyCombatEntity` (both stay as wrappers until callers move) | `src/model/state.js`, `src/engine/runCombat.js`, `src/engine/combat.js` `createCombat` | Yes |
| 3 | Intents from cards: `buildIntent` and `presentIntent` read the card, not the move; the plan stores `cardId` | `src/engine/combat.js`, `src/engine/combatRoundsAdapter.js`, `src/engine/enemyIntentProjection.js`, `src/model/enemyMoveCards.js` | Yes |
| 4 | AI policies as a registry: `weighted`, `sequence`, `scored`, each a pure function of (candidates, state, profile, rng); the hard-coded rules in `weightedMovePick` and `QUEUE_MAX` become profile settings | new `src/engine/aiPolicies.js`, `src/engine/combat.js`, `src/engine/combatRoundsAdapter.js`, `engine/modules/enemies/*` | Yes |
| 5 | Piles on any combatant: draw, hand, discard and exhaust, on a new `enemyDeck` rng stream so no other stream moves; no character uses them yet, so snapshots stay byte-identical (CM11a) | `src/engine/cardZones.js`, `src/engine/combat.js`, `src/engine/combatSnapshot.js` | Yes |
| 6 | Built mode switched on per character (opt-in data, CM11b); the player's run builds through the same factory from Class and Loadout records (CM13) | `src/engine/combat.js`, `src/model/state.js` `createRunState`, `src/model/loadout/*` | Yes |

## 6. SPEC.md sections to amend

| Section | Change |
| --- | --- |
| §3.3 Domain model | Record kinds and containment are game data; list AshenSpire's kinds |
| §3.11 Seeded RNG | Add the `enemyDeck` stream |
| §3.12 Save format | Combatant piles, `cardId` in plans, `characterId` and `loadoutId` on the run |
| §4.6 Enemy intents | Moves are cards; scripted and built modes; policy and profile knobs |
| §4.6a Enemy SP pool, §4.6b commitment | Read cards and deck entries instead of moves |
| §5.1 Classes | Class and Subclass records; Loadouts as kits |
| §5.3 Enemy roster | Enemies are characters with the enemy flag |
| §14.1 Deck editor | Decks and Loadouts are the same records Studio edits |
| §16 Versioned JSON game profile | The game manifest's `studio` block, kinds and hierarchy |
| §17 FixCore combat rules | Enemy level scaling applies to characters with the enemy flag |

## 7. Saves and replays

- A saved fight does not freeze its moves. On restore, `EnemyDefinitionOf`
  (`src/model/enemyMoveSet.js`) looks each move up in the live registry by `enemyId` and move id;
  only an instance's `extraMoves` are saved with it.
- So move ids must stay stable through CM6 and CM7: the card projection keys each projected move by
  its old move id. A test restores a saved fight from every CM0 snapshot and checks that every move
  id it references (plan, intent, pending move, history) still resolves.
- Old mid-fight saves are not converted (owner decision B, 2026-12-05). When CM9 changes plans to
  `cardId`, a run saved by an older build is cleared by the existing build-wipe path
  (`src/engine/buildWipe.js`), and the title tells the player why ("Saves from an older build were
  cleared."). There is no `legacyMove` index for saves.
- That wipe is a dev toggle that must be off before a public release (SPEC §3.12), so CM9 lands
  while it is on.
- A run saved after CM13 carries `characterModelVersion: 1`, `characterId`, `loadoutId`, and
  `cardId` in plans.

## 8. Proof: migrate first, change behaviour later

1. Before any change, record a seeded replay snapshot for every enemy: each of the 65 enemies
   fights a fixed bot (`tools/coresim.mjs` path) on 5 seeds; the snapshot is the full action log,
   intents, rng draw counts per stream, and end state.
2. Every migration step (section 5, steps 1 to 5) must reproduce those snapshots byte for byte.
3. A golden test proves the projected `def.moves` deep-equal today's `act*Enemies.json` moves for
   all 237 moves, before the moves are deleted from the act files.
4. Only CM11b may change a snapshot, and only for a character whose data was switched to built.
   Switching it back restores the snapshot.

### The CM0 snapshot file

`tools/character-replay.mjs` plays every enemy on a few seeds and records digests in
`tests/fixtures/character-replay-snapshots.json`. It exists to prove that moving enemies and
players onto the character model (CM1 to CM3) is a byte-identical move.

- `tests/character-replay-coverage.test.mjs` (core) checks the file covers the roster.
- `tests/character-replay.test.mjs` (slow lane) replays every fight and compares digests.
- Any change to enemy behaviour (balance, content or a rule) changes the digests on purpose.
  A content PR that does so reruns `node tools/character-replay.mjs --write` and commits the
  new file in the same PR. `--check` prints that command when fights differ.
- A migration PR that is meant to change nothing never regenerates the file.

## 9. Studio surfaces

Every surface below reads the kind registry (section 2). None names Character or Class in code.

| Surface | What it shows |
| --- | --- |
| Gallery | Character cards and Class cards beside Loadouts, Decks, Cards and Items, with box art (`tile` in the kind file). The type picker lists every registered kind |
| Solution Explorer | The containment tree from `hierarchy.json`: Characters > a character > Classes and Loadouts > Decks, Relics, Equipment > Cards. A flat folder per kind stays available |
| Inspector | The kind's `sections` in order. Character: Identity (name, art, tier), Flags (`enemy`, `mode`), Stats, Classes, Loadouts, then Script (scripted) or AI (built). Class: Identity, Subclasses, Card pool, Loadouts offered, Class tree. Loadout: Class, Relics, Equipment slots, Decks. Deck: Order, Entries (copies; weight, repeat cap and lock for scripts), Reserve |
| Code view | The record's JSON file, as today for cards and items |
| Modules pane | Every module on or off, its mode, and every setting from its schema (AI profiles included) |

The `enemy` flag and `mode` are plain fields. A section can declare `shownWhen` (a field value),
so the Script and AI sections swap when `mode` changes, with no code.

Building an enemy exactly like a player character:

1. New > Character. Turn `enemy` on. Set `mode` to `built`.
2. Drag a Class onto it (or create one from its right-click menu).
3. Drag a Loadout onto it, or right-click > Create child > Loadout.
4. Drag relics, equipment and decks onto the Loadout; drag cards onto the decks.
5. Pick an AI profile in the AI section. Press Play in the Play pane to fight it.

### 9.1 Reference tools: copy these patterns

| Surface | Reference | What we borrow |
| --- | --- | --- |
| Kind registry | Unity ScriptableObjects; Unreal Data Assets | A kind is a typed data asset; a record is an instance edited in the Inspector |
| Table-shaped kinds (CSV, balance rows) | Unreal Data Tables | One row per record, columns from the row schema, edit in a grid |
| Inspector | Unity Inspector; Unreal Details panel | Sections from the type, foldouts, per-field reset to default, multi-select edits shared fields |
| Variants | Unity Prefab Variants; Unreal Blueprint child classes | Base plus overrides, overridden fields marked bold, "revert to base" per field |
| Containment tree | Unity Hierarchy; Godot scene tree | Drag to re-parent, drop on a node to add a child, right-click to create a child |
| Kind and component composition | Unity Add Component; Godot resources | "Add component" button lists allowed kinds; a component is a reusable data resource |
| Gallery | Unity Project window; Unreal Content Browser | Thumbnails with box art, type filter, search, drag from browser onto a slot |
| Tag pickers | Unity Layers and Tags dropdown | One shared list, picked from a dropdown, edited in one place |
| Solution Explorer, docking, Code view | Visual Studio | Dockable panes, file tree, open the record's JSON as a document |
| Find references | Unity "Find References In Scene"; Visual Studio Find All References | List every record that links this one, click to jump |
| Modules pane | Unreal Plugins window | One line per module, on or off, restart note where needed |

## 10. Composition, like Unity or Unreal

All of it is generic over the kind registry and `hierarchy.json`, so it works for any kind in any
game package.

### 10.1 Drag and drop

- Drop a child on a parent: allowed when a containment rule links the two kinds. A card onto a
  deck, a deck, relic or item onto a loadout, a loadout onto a class or character, a class onto a
  character.
- Drag a link out of a parent to remove it. The record itself stays.
- Drag a field onto a section, or a section onto a kind, in the kind editor: edits the kind file.
- Drag a kind onto another kind in the hierarchy view: adds or moves a containment rule.
- A drop the rules forbid shows why on hover and does nothing.

### 10.2 Right-click menu on every object

| Command | What it does |
| --- | --- |
| Create child > kind | A new record from the child kind's `template`, already linked |
| Duplicate as variant | A new record with `extends` set to this one, holding only its overrides (the `extends` merge in `src/config/extendsMerge.js` the project already uses) |
| Convert | Scripted to built and back (10.3); change kind where two kinds share fields |
| Move to config | On a hard-coded value the coverage tool lists (10.4) |
| Make built-in | The reverse, where it makes sense (10.4) |
| Find references | Every record and file that links this one, from the containment rules and `whereUsed.json` |
| Open in Code view | The record's JSON |

The menu entries are data (`actions` in the kind file plus a shared default list), each a
generic action id. A game adds a command by naming an action, not by writing a menu.

### 10.3 Scripted and built, one action each way

- Scripted to built: the script deck becomes a Loadout deck with `order: shuffle`; entry weights
  stay as deck entry weights; phases stay as rules. Lossless: every field is kept.
- Built to scripted: the active Loadout's first deck becomes the script with `order: weighted`;
  weights the deck lacks take the AI profile's `kindWeights`. The old values are kept in the record
  so switching back is lossless.
- The conversion is a pure data transform in the Studio action registry; the proof is a round-trip
  test (A to B to A equals A) over every character.

### 10.4 Move to config, and back

`tools/studio-coverage.mjs` already lists hard-coded JS tables as sources (`#anchor` rules).
"Move to config" turns one into data:

1. Studio shows the hard-coded table with its file and anchor.
2. It writes a JSON entry in the game package with a `$note`, under the content pipeline
   (`games/ashenspire/content/*.json` read through `src/content/balance.js` as `balance.<name>`).
3. A codemod rewrites the code to read it. It only handles safe shapes: a constant number, a
   constant string list, a constant table of numbers and strings. Anything else is listed as
   "needs a coder" with the reason.
4. It runs the output-unchanged proof (the game build and the seeded replays before and after).
5. It lands as a branch with one commit for review, not as a direct save.

"Make built-in" is the reverse and is offered only where code is the better home: a scripted
character's moves (10.3 is that case), or a value a module marks `internal` (caches and contract
codes stay in code, per CODE-STYLE).

## 11. Full control: what the ratchet counts

"I want full control over the game via the tool." The end state is measurable:

- 100% of game config sources have a Studio surface, as counted by
  `node tools/studio-coverage.mjs` (492 sources and 27% today).
- Engine knobs count as sources: AI profiles and policies, rule toggles (the simple-combat flags),
  module switches and settings, and hook and trigger vocabularies (`engine/mechanics`, effect and
  trigger DSL lists). Each is readable and editable through the schema-drawn surfaces.
- A ratchet test in CI fails when coverage drops, when a new config file lands without a rule, or
  when a JS file gains a tunable literal (the literal counter in
  `tools/score-studio-literal-baseline.mjs`, extended from Studio to `src/` and `engine/`).
- The floor rises each phase: the target per phase is in COVERAGE-PLAN.md.

## 12. Using it for another game

A new game is a new folder, `games/<game>/`. It needs:

| Part | What |
| --- | --- |
| `game.json` | Manifest: id, core version, modules, packs, and a `studio` block naming the kinds folder, `hierarchy.json`, sections, field sets, text table and adapter |
| `studio/kinds/*.json`, `studio/hierarchy.json` | Its record kinds and containment rules |
| `studio/sections/`, `studio/fieldSets/` | Its Game content sections and field sets |
| `bundles/`, `presets/` | Module choice and settings |
| `packs/` | Its content |
| `ui/screens/*.json` | Its screens, over the shared `engine/ui/` components |
| `studio/adapter.js` | Optional game code Studio may call (card text, scoring). The only place Studio reaches game code |

Studio opens a game from the project file or `--game games/<game>`; it reads the manifest, then
everything else from the paths the manifest names. Storage keys and file schema names come from
the manifest id.

## 13. Where today's code breaks the split

Ordered by how much each blocks the work above. Each is a Phase 0 task in COVERAGE-PLAN.md.

| # | Violation | Where | Blocks |
| --- | --- | --- | --- |
| 1 | Record kinds are wired in code: per-kind branches in about 13 files, while their names sit in three configs | `studio/galleryContentKinds.js`, `workspace/gallery/galleryEntries.js`, `workspace/explorer/explorerModel.js`, `workspace/code/codeDocuments.js`, `tile*Actions.js`, `boxArt/boxArtRecords.js`, `workspace/deploy/*`; configs `galleryToolbar.json`, `workspace/config/gallery.json`, `workspace/config/explorer.json` | Character and Class kinds, every new kind |
| 2 | The Inspector is per kind in code (card and item sections); only the Game content tab draws fields from config | `workspace/inspector/*` | Inspector for new kinds |
| 3 | No containment model: decks hold `cardIds`, loadouts hold `itemKeys` and `assignedClassId`, deploy targets are `class:deck` strings | `customDecks.js`, `loadoutStore.js`, `studioDeploy.json` | Drag and drop, hierarchy, re-parenting |
| 4 | Save is per kind | `loadoutStore.js`, `customDecks.js`, `studio/packCardSave.js`, `studio/itemEdits.js`, `studioSaveFiles.json` | Saving new kinds |
| 5 | The game's sections and field sets live inside Studio | `tools/score-studio/contentEditor/contentEditor.json`, `sections/`, `fieldSets/` | Other games |
| 6 | Class ids written in Studio code | `deckCatalog.js`, `studio/cardModel.js`, `studio/studioState.js`, `studioToolsModal.js` | Class records |
| 7 | Subclasses are a JS table in the game code | `src/model/subclassCardGenerator.js` `definitions` | Class records |
| 8 | 121 Studio files import game code from `src/` directly (`textTemplate`, `combatPower`, scoring, `chargedCost`) | `tools/score-studio/**` | Other games |
| 9 | Engine kernel names AshenSpire content kinds and tags (`enemyCards`, `enemyRelics`, `character.enemy`, about 24 places) | `engine/kernel/gameConfig.js` | Kinds as data in the engine |
| 10 | Module manifests hold game instances (`minion`, `elite`, `boss`) | `engine/modules/enemies/module.json` | Other games |
| 11 | Storage keys and schema names say `ashenspire` (27 lines) | `cardEditorDock.js`, `customDecks.js`, `galleryZoom.js` and others | Other games |

A guard test keeps the split: it fails when Studio or engine core code names a kind, class,
character or card id from a game package, the word `ashenspire`, or imports from `src/` or
`games/` outside the adapter. Today's hits go in a baseline that may only shrink.

## 14. Open questions

The code could not settle these. Each has a default the plan follows until the owner answers.
Settled: old mid-fight saves are dropped by the build wipe, not converted (B; section 7).

| # | Question | Default | Why it matters |
| --- | --- | --- | --- |
| 1 | AI weights on the deck entry (A) or on the character, per card (B)? | A | B is needed only if two characters share one deck with different weights |
| 2 | Every character needs a Class (A), or Class is optional for scripted characters (B)? | B | A means 65 enemies need class records before migration |
| 3 | A Loadout with several decks draws from all of them merged (A) or from one active deck (B)? | B | Decides the pile code in step 5 |
| 4 | One player Character per class as today (A), or one Character whose class is picked at creation (B)? | A | B changes character creation and saves |
| 5 | A Subclass is a Class with `parent` (A) or its own kind (B)? | A | Decides the Class kind file and the class tree |
| 6 | Built characters use the module's bias defaults 1.5, 2, 1.3 (A), or 1 until tuned (B)? | A | Built enemies play differently from day one under A |
| 8 | Class, Loadout and Deck files stay in `games/ashenspire/content/` (A) or move to `games/ashenspire/packs/core/<kind>/` (B)? | A | B fits "the game is the package" but is a large file move |
