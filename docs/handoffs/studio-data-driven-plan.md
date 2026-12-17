# Score Studio: data-driven restructure plan (from the owner's #3158 review)

Owner review: "repeated methods from other files… consolidate and restructure. magic strings. Not data driven. Needs JSON call." Owner rule: every game/tool value comes from JSON that Score Studio itself edits; code is engine/tool only.

## What the survey found (origin/dev after #3158)

- About 600 player-facing strings in code; only 12 of 62 modules use StudioText.
  - Heaviest: artTab 52, scoringPersistence 28, scoreBreakdown 27, cardJsonDialog 27, addFeatureList 25, effectText 24.
- About 45 tunable numbers in code (timings, limits, defaults, fallbacks).
- Storage keys are split between code (draft, nameSetsUi, cardEdit, studioState, cardEditorDock, galleryZoom) and JSON.
- Game values are copied into Studio code: "+5 Poise/stack", max rank 10, status labels (5 tables).
- Repeats:

| Pattern | Copies |
|---|---|
| `element(id)` helper | 8 |
| raw getElementById | 193 |
| event-name constants (CLICK_EVENT ×21) | 57 |
| StudioText key tables | 8 |
| ways of building `<option>`s | ~10 |
| "edit selected entity → history → render → draft → toast" pipelines (card vs item); cardCommands inlines it 4× | 2 |
| override readers (card vs item, different clamps) | 2 |
| JSON_INDENT | 3 |

- `scoringControls.js` + its JSON (a generic bindings loop, 0 literals) is the model to copy.

## Proposed structure

Shared helpers in `tools/score-studio/studio/kit/`:

| Module | Job |
|---|---|
| dom.js | ById / MaybeById / Query / On / Delegate / Fill; event and key names once |
| studioConfig.js | one reader for shared config; templated selectors |
| controlBinder.js | `BindControls(bindings, actions)`, the one table-wiring loop for every *Controls / *Edits module |
| text.js | `TextGroup(prefix)`, `Notify(key, tokens)`, `CountText` for one/many |
| optionList.js | every select / optgroup |
| numberField.js | parse + clamp from a JSON rule |
| storage.js | every localStorage key by name from config |
| features.js | feature-value kinds (effect:/status:/kw:/tag:) |
| entityEditor.js | **base class** `EntityEditor` (Selected, Edit, Insert, Remove, ApplyOverride); `CardEditor` and `ItemEditor` extend it |

JSON:
- A value used by one module stays in that module's `studio/<module>.json`.
- A value shared by 2+ modules goes to `studio/config/{dom,storage,limits,features}.json`.
- Every value has one home and a `$note`.
- Words only as StudioText keys.
- Game numbers are never copied: they are read from scoring/balance and passed as text tokens.

## Waves (one PR each, behaviour-identical)

Each wave is verified with the screenshot compare, the DOM/listener probes, the Studio suites, and a literal ratchet test.

| Wave | Scope |
|---|---|
| W0 | Literal ratchet test (per-file max literals, allowlist only shrinks); comparison test fix (patch body to a fixture file, constants to fixture JSON, formatting) |
| W1 | kit/dom + studioConfig + config/dom.json |
| W2 | controlBinder: every Wire() becomes a bindings table |
| W3 | kit/storage + config/storage.json |
| W4 | kit/text: remove key tables, ~35 raw toasts to studioText |
| W5–W6 | player text to studioText (editor modules, then art/score/persistence/sandbox…); one shared status-label table; game numbers as tokens |
| W7 | optionList + features (Add Feature groups in JSON) |
| W8 | config/limits + numberField (~45 tunables) |
| W9 | EntityEditor base, CardEditor / ItemEditor (highest risk: undo bursts, autoName, card vs item clamps kept as data) |
| W10 | content ids from one shared module (engine's own ids) |
| W11 | sweep: allowlist down to engine internals only |

Risks:
- 3 source-contract pins match literal text.
- The comparison test hardcodes the draft key.
- JSON import attributes in the standalone build.
- The kit modules must be listed in the manifest.

## Owner decisions (2026-11-29)

- **Tool settings:** Studio gets a "Tool settings" editor for `studio/config/*.json`, so every Studio value can be changed from Studio.
- **Words:** both text sources are supported. A setting in the Studio's own config chooses where tool words come from: `studioText/*.json` or `uiStrings.csv`.
- **Clamp and round rules:** the card and item rules are Studio configuration, editable in Studio, with no game code change needed.

## Questions put to the owner (answered above)

1. Studio-editable: how does Studio edit studio/config/*.json and the module tables (dom ids, limits, storage keys)? The options:
   - Treat them as tool internals edited as JSON files.
   - Expose them in a Studio "Tool settings" editor.
2. Words: CODE-STYLE says player text goes in uiStrings.csv; the Studio uses studioText/*.json (editable in Studio's wording editor). Keep studioText for tool UI?

## Addendum: making every value editable in Studio

### What Studio edits today
- **Game content tab** (`contentEditor/contentEditor.json`): cards, enemies, relics, routes, rewards, shops, feature mechanics (`games/ashenspire/content/features/*`), and Wording (`games/ashenspire/content/uiStrings.csv`).
- **Weights tab:** `games/ashenspire/content/scoring.json`.
- **Card templates:** `games/ashenspire/templates.json`.

### Gaps
- `studioText/*.json` (about 1,429 tool words) has no Studio editor.
- `statuses.json` and `keywords.json` have no Game content section.

### Remove copies; read the game's own values
| Value | Where it already lives |
|---|---|
| Bonus Poise name and `poisePerStack` (5) | `features/defense/barrier.json` |
| Status and keyword names | `statuses.json`, `keywords.json` |
| Tag labels | `scoring.json` |

- The 5 status-label tables and the hardcoded "+5" go.
- New Wording rows `effect.<op>.name` give the effects their display names.
- The Add Feature list becomes an ordered list of ids, taken from `scoring.effects`.
- `scoring.json` `effects.gainBarrier.basis` also hardcodes "+5 Poise". Flag it as a duplicate.

### Where values move
- **blankCard:** becomes a `blank` template in `templates.json` that extends `cardBase`.
- **Scoring-rule numbers:** move into `scoring.json` and are edited on the Weights tab. These are the tag fallbacks, the hybrid share, the score tolerance, area enemies, status rounds, max rank (it already exists there), and max stacks and amount.
- **Tool tunables:** move to `studio/config/studioSettings.json`, edited in a new "Studio settings" section. Adding that section is a config-only change in `contentEditor.json`.
- **Studio words:** follow the owner's "both" decision. A new `studioWording` section edits `studioText/*.json`, and a setting in Studio config chooses the text source: studioText or uiStrings.csv.
- **Wiring** (DOM ids, selectors, events, storage keys): each lives once in the module tables and `config/dom.json` / `config/storage.json`. Studio shows them through `lockedKeys`, as they change together with `index.html`.

### Wave changes
- **New step after W0:** add the Statuses, Keywords, Studio settings and studioWording sections.
- **W5:** labels come from feature, status and keyword names and from Wording rows.
- **W7:** the effect ids come from `scoring.effects`.
- **W8 splits in two:**
  - W8a puts the scoring-rule numbers into `scoring.json` (prove it with `combat-power:check` showing identical scores);
  - W8b puts the tool tunables into `studioSettings.json`.
- **W9:** blankCard moves to `templates.json`.
- **Clamp and round rules:** the card and item rules go into Studio settings (owner decision).

### Risks
- Two editors could write `scoring.json`. Keep its fields on the Weights tab only.
- Moving card text into Wording changes the game's text path. Prove it with card-face snapshots.

## Architecture direction (owner, 2026-11-29)

Owner's words: "the engine should serve as a set of methods and templates and hooks for the score studio to interface with and create the json files it needs to configure the game … the game code should really rarely be changed except for formatting creating new parent method templates/generics/interfaces. most work should be through the studio."

What this means for the plan:
- **Engine as a toolkit.** The kit modules and the EntityEditor base are the "parent method templates, generics and interfaces". They are generic, have no knowledge of particular content, and take every value as JSON.
- **New behaviour goes in JSON.** It is added as a new JSON entry: a table row, a template, a setting or a wording row, all editable in Studio. New code is written only when a new generic hook is needed.
- **Every wave states its hook.** Each wave names the generic it adds, for example BindControls, FillSelect or EntityEditor. It then shows that at least one existing feature can be changed purely through Studio-edited JSON, with no code change.
- **The literal ratchet enforces this.** It keeps specific values from creeping back into code.
