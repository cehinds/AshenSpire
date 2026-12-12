# Game content editor

Score Studio's Game content tab. Sections and fields live in `contentEditor.json`.
Words, class names and sizes live in `contentEditorUi.json`.
Adding a section or a field is a config edit; no code change is needed.
A long section or field set sits in its own file under `sections/` or `fieldSets/`.
The config names it with `{ "$include": "sections/name.json" }`; keys written beside it win.
An included list is spliced into the list that holds it (`jsonIncludes.js`).

## Form kit (`formKit/`)

Shared parts any section can use from config. Every word they show is in
`contentEditorUi.json` under `formKit.text`; every class is under `formKit.classes`.

### Option sources

A source names a list in config. Fields use one as `from` (dropdown options),
`suggest` (text suggestions) or `tokens` (a token list).

- `{ "options": ["a", "b"] }`: a fixed list.
- `{ "file": "games/ashenspire/content/statuses.json" }`: the `id` of each item in that file.
  - `path`: a dot path inside the file to the list (default: the whole file).
  - `key`: which key of each item to list (default `id`).
  - An object instead of a list gives its keys; a list of strings gives the strings.
  - A `.csv` file reads as its rows, each an object keyed by the header (`nodes.csv` rows by `id`).
  - `whereIn`: `{ "column": ["a", "b"] }` keeps items whose every named key holds a listed value.
  - A missing cell reads as `""`, so `"visibility": [""]` keeps rows with no visibility set.
- `{ "section": "cards" }`: the ids another section lists (its `file`, `each` path and `keyField`).
  - A folder section lists the `keyField` of each of its open files.
- `{ "entry": "values" }`: keys or ids inside the entry being edited, read fresh each draw.
- `dropPrefix` takes a leading text off each option (`damage:` turns `damage:slashing` into `slashing`).
- `labelField` names the item column a `select` shows for each id (a class by its `name`).
- `prefix` and `suffix` wrap every option.
  - `{ "entry": "values", "prefix": "{values.", "suffix": "}" }` gives `{values.damage}`.
- `{ "records": "decks" }`: the ids of records Studio holds in memory, from the reader the host registered.
  - `RegisterRecordSource(name, read)` in `formKit/recordSources.js`; `key` picks the item key (default `id`).
- `{ "any": [source, source] }`: every member's options in order, once each.
  - Rule numbers use one to list both `{values.x}` and `{derived.x}`.
- Code: `SourceOptions(source, { store, sections, entryValue })` in `optionSource.js`.
  - `SourceItems` gives each option with the file item it came from (`{ value, item }`).

### Field types

- `select`: a dropdown.
  - `options`: a fixed list (unchanged behaviour), or `from`: a source.
  - With `from`, a stored value missing from the list still shows, marked red.
  - With `from` and `omitEmpty` or `allowEmpty`, a blank choice removes the key.
  - `optionWords`: an object of stored value to the word the dropdown shows for it.
- `choiceLines` (`formKit/choiceLines.js`): one dense select line per item of an object field.
  - `valueKey`: the item key the select writes; `labelKey`, `hintKey`: the item's label and hover.
  - `from`: the choices (a source); `optionWords`: dot path in the entry to their words.
- `allExceptOnly` (`formKit/allExceptOnly.js`): an All checkbox, then one checkbox line per option.
  - Stores `{ "all": true, "except": [], "only": [] }`; a missing value reads as all.
  - The key names, the missing-key default and the words live in `formKit.allExceptOnly`.
  - `from`: the options; `labelKey`, `hintKey`: the item columns its line shows and hovers.
  - All on: every option shows ticked; unticking one adds it to `except`.
  - All off: the ticks are `only`; turning All off copies the ticked options into `only`.
  - Turning All on clears both lists.
  - `groupBy`: an item column; options sharing a value sit under one heading line.
  - `groupSource`: the source whose item with that value heads the group.
  - A heading shows the same `labelKey` and `hintKey`; its checkbox ticks its whole group.
- `attributeWeights` (`formKit/attributeWeights.js`): one number line per item of `from` (the attributes file), written as a flat key of the entry itself (`rules.stamina.agility`).
  - Give it no `path`; it edits the whole entry. `labelKey`, `hintKey`: the item columns its line shows and hovers.
  - An emptied line removes the key; it never writes 0. Stat formulas uses it on every row.
- `pairGrid` (`formKit/pairGrid.js`): a row-by-column table with one editable cell per pair.
  - `adapter`: the name of an entry in `formKit/pairGridAdapters.js` (rows, pair key, read, apply).
    A second pair table is a new entry there, not new renderer code.
  - `toggle`: the cell checkbox (`cellKey`, `dataKey`, `labelKey`); ticking it shows the sides.
  - `sides`: each side lists a `partSet` from `partSets`; `optional` puts the side behind a toggle.
  - A part is `select` or `number`; `optionsFrom` names a list or a source in the field.
  - `showWhen` shows a part only while another part of the side holds that value.
  - `diagonal`: disables the cell where the row and column match; `cornerKey` words the corner.
  - The stance matchups adapter writes `triangle.stances[*].beats` (the stance rules picker's
    store) and `triangle.outcomes`; `defaultFrom` is the base triangle, so unticking a base pair
    sets it neutral and a merge keeps it off.
  - Classes, data attribute names and renderer words live in `formKit.pairGrid`.
- `modifiers` (`formKit/modifiersField.js`): Target, Op and Delta, then an optional condition.
- `reactionGrants` (`formKit/reactionGrantsField.js`): hand cards a carrier lets its holder play as a reaction.
  - Each row is a card condition, an optional state condition and a note.
  - `cardsKey`, `conditionKey`, `noteKey`: the keys a grant is written under (`fieldSets/reactionGrants.json`).
  - Add it to any section with `{ "$include": "fieldSets/reactionGrants.json" }`.
  - Relics, Equipment and Player classes use it; the engine collects it like `modifiers`
    (`games/ashenspire/content/entityModifiers.json`, `reactionGrants`).
- Conditions (modifiers and grants) are drawn by the card inspector's own parts, never one-off controls.
  - `studio/workspace/inspector/conditionTree.js` draws them: one dense row per condition, an ALL/ANY
    chip per group with its children indented, × on hover, "+ ADD" at the top. Chips are `choiceChip.js`.
  - `studio/workspace/inspector/conditionRegistry.json` is its single registry: `predicates` (id, label,
    `params`), `groups` (all, any) and the `contexts` that say which of them each field offers.
  - A new predicate is a row in `predicates` plus its id in a context's `kinds`; no code changes.
  - A new context (a field that offers a different set) is a row in `contexts`.
  - `formKit/inspectorParts.json` lists the inspector modules the fields load; add a path to reuse another.
- `blockList` (`formKit/blockList.js`): an ordered list of blocks, each a kind from a catalog file.
  - `methods`: `{ file, path, labelKey }`, the catalog: an object of kinds, each with `params`.
  - A param is a type word, or `{ type, label, hint, min, max, default }`; the block shows only its kind's.
  - `methodKey`: the key that names the kind in each block (default `method`).
  - `paramInputs`: the input per param `type`; `paramInputsByParam`: one input for `<kind>.<param>`.
  - A new block, and a kind switch, fill each missing param from its `default`.
  - `reorder: true` adds up and down buttons; `labelled: true` draws each block as a card with param labels.
  - `colorText` is a colour input (picker and text) for `#rrggbb` and CSS colours.
  - Mechanics rules (`featureRules`) use the same block rows for their steps.
- `triState` (`formKit/triState.js`): Any, Yes or No for a condition; Yes writes `true`, No `false`, Any removes the key.
- `numberOrToken`: a number, or a token picked from `tokens`.
  - Anything else turns red and is not written.
  - A stored token missing from the list turns red.
- `wording`: text (`multiline` for a box) plus a token picker and a live preview.
  - `tokens`: the source the picker lists; picking one inserts it at the cursor. No `tokens`, no picker.
  - `previewFrom`: dot path in the entry the preview fills tokens from (default: the entry).
  - `preview: false` hides the preview; `strictTokens: true` marks unlisted `{tokens}` red.
- `list`: one input per item (`itemType`); `omitEmpty` removes the key when the last item goes.
- `boolean`: a checkbox (`scalarRenderers.js`).
  - `default`: what a missing key means (`true` shows it ticked).
- `map`: name to value pairs; `valueType` renders each value.
  - `fixedKeys: true`: names show as text, with no add, rename or remove.
  - `keySuggest`: a source the name box suggests from.
  - `keysFrom`: a source whose names each get a row (with `extraKeys`, fixed names added after them), so a new name in the source gets a row; blank rows write nothing until edited.
  - `skipKeys`: keys not drawn; Save keeps them as they are.
  - `noteKey`: the key whose text shows as a hint above the rows.
  - `groupType`: the renderer for an object value; `map` gives a sub-map with the same options.
  - Studio words uses all three over `tools/score-studio/studioText`, one entry per area file.

### Field options

- `lineClass`: a class name added to this field's line, such as `ce-label-wraps` for a long label.
- `alsoWrites`: dot paths that get the same value whenever this top-level field is edited.
  - The card `staminaCost` field lists `cost`, so the form edits one cost and both keys match.
- `defaultFrom: { file, path }`: a missing key shows the value at `path` in `file` (`defaultFrom.js`).
  - A bundle setting left out plays its module default, so the form shows that number.
  - Nothing is written until the field is edited; a map edit then writes the whole map.

### Section options

- `each` may name a list or an object; an object's keys become the entries.
- `listValues`: providers in `listValues.js` whose values `listValue` may name.
  - `testSwitches` gives `{testsOn}` and `{testsTotal}` for a `tests/registry.json` file.
- `actions`: buttons in the form head, each `{ handler, label, title }`.
  - The host registers the handler with `RegisterSectionAction(name, (context) => ...)` in `sectionActions.js`.
  - `context` is `{ entry, section, store, setStatus, reload }`.
- `knownIds`: `{ name: source }` lists of ids a check may compare against (the Fight setups section uses it).
- A templates kind with `copyOnCreate: true` starts a New entry as a full copy of its template, not an `extends`.
- `fixedEntries: true`: entries are not game ids, so no Where used and no Delete.
  - A folder section honours it too: each file is an entry with neither.
- An `entries` group with `each` may also name:
  - `skipKeys`: keys of the object that are not entries (a block's own `$note`).
  - `fieldSetBy: { key, prefix, fallback }`: each item adds `fieldSets[prefix + item[key]]`.
  - The added set follows the section's fields; `fieldSets[fallback]` stands in when it is missing.

### Problems on the field

- A problem is `{ path, message }`, with `path` relative to the entry (`effects.0.status`).
- The field at `path` turns red; the top-level field above it lists the message under itself.
- Save writes nothing while any problem remains, and says how many fields to fix.
- Section checks: register `RegisterFieldCheck(name, (entryValue, context) => problems)`
  from `fieldChecks.js`, then list the name in the section's `"fieldChecks": [name]`.
  - Checks run on every entry when the section loads, and on the edited entry after each change.
  - `context` is `{ kit, entryKey, sectionId }`.
  - Build messages from JSON: `KitText(kit, key, words)` fills `formKit.text[key]`.
- Renderers report their own, with `message` or `null` to clear:
  - `context.problems.ReportField(path, message)`: typed text refused and not written; gone when the form is left.
  - `context.problems.ReportStored(path, message)`: a stored value is wrong; holds Save until fixed.
- `FieldProblems` (`fieldProblems.js`): `Scope(key)` per entry; a scope has `Report(owner, list)`,
  `ReportField`, `ReportStored`, `At(path)`, `Under(path)`, `ResetInput()`, `ResetFields()`;
  `Count()` covers every scope.

### Render context

`ContentSection.FieldContext` gives each renderer `Control(field, value, context)`:

- `onChange(value)`, `refresh()`: write the value; redraw the form.
- `path`: this control's problem path; list and object rows extend it.
- `options(source)`, `listId(source)`: a source's options; a datalist id for it.
- `items(source)`: the options with the file items they came from (`SourceItems`).
- `entryValue()`: the entry being edited.
- `kit`, `problems`, `slots`: the kit config, this entry's problem scope, the drawn form's marks.
- `root(file)`: an open file's parsed value (the section loads every file its sources name).

## Option lists (on/off rows)

An option list is a set of rows keyed by id where each row has an on/off flag (`enabled`, or
`active`). Studio pickers, the game and the list editor all read the same rows.

- Pure helpers: `engine/core/features/optionLists.js` (`ActiveRowIds`, `InactiveRowIds`,
  `IsRowActive`, `SetRowActive`). A row with no flag is on.
- Reader: `WithoutOffFeature(items, kind, idOf)` and `OpenProjectHidden(kind)` in
  `studio/features/offFeatureFilter.js` return only the active rows, minus what an off feature owns.
- Editor: `RenderOptionListEditor({ store, file, kind, onChange })` in `optionListEditor.js` draws
  the active rows with a remove mark and a "+ Add" button that offers the off rows. It only flips
  the flag; the row's values stay. The model is `optionListModel.js`
  (`OptionListState`, `SetOptionActive`).
- Mount it in a section by adding `"optionList": "<kind>"` to the section JSON (see
  `sections/derivedStats.json`).
- Add a new list: put its source in `studio/features/offFeatureFilter.json` under `lists.<kind>`
  (`file` ending, `rowsKey`, `flag`), and add the kind to `kinds`. Add a new option by adding a row.

## Mechanics (`mechanics/`)

Feature files under `games/ashenspire/content/features/<family>/`, one per entry. Sections extend the
`mechanicsFolder` template; words and classes are under `mechanics` in `contentEditorUi.json`.

- `featureValues` (path `values`): one number line per key of the entry's `values`; the label
  and hover come from the entry's `fields["values.<key>"]`.
- `featureParts` (path `parts`): one line per `fields` path under `parts.`: a select for
  `options`, else a checkbox, number or text by the stored value.
- `featureRules` (path `rules`): an event select (`events` source) and steps; each step has a
  method select (`methods` source, shown by `labelKey`) and one input per setting, typed by
  `paramInputs[<param type>]` (else `defaultParamInput`).
  - A `quantity` setting picks a `quantities` key.
- Feature ids (`requires`, `featureId`) read the source `{"folder": "games/ashenspire/content/features"}`.
  - Every family lists, and Mistakes also see the other families' files.
  - Keys starting with `$` are never options.
- `listWords` on a section shows a stored value as a word in the entry list (`default` for
  missing); a `boolean` field's `default` is what a missing value shows.
- `featurePanels: true` draws the panels under the form (`mechanics/featurePanels.js`):
  - Rules in plain words: `RuleSentences` on the compiled feature.
  - Mistakes: `BuildFeatureCatalog` over `featureFiles` and every entry of the section; the
    `featureCatalog` field check puts each one on its field and holds Save. `warningCodes` only warn.
  - Try it: the compiled `parts`, every token filled, so a changed value shows at once.
  - Saves (`savesPanel.js`): `modelVersion` and the steps in `migrations`.
    - An edit to the saved model shows Write step; one click adds the step and raises the version.
    - An untouched step offers Rewrite step after a later edit, or Remove step after an undo.
    - A step edited by hand gets no button; edit it in JSON.
    - A stale step holds Save until it is rewritten or removed.
    - Words and actions are under `mechanics.saves`.
  - New makes `<folder>/<id><fileExtension>` from a template (through the create-only file
    save; the folder is listed in `createFolders`).
  - Remove refuses while a feature needs it or `ContentApi.WhereUsed` finds its `statusKey` status.

  - `keyPrefix`: text put before each item's key, so two groups with the same keys stay apart.
  - `optionLabels`: a dot path in the entry to a `{ value: name }` map; each option shows its name.
- `chargedCost: { file }`: the field edits the card field the game charges, named in that rules file.
  - Its path, label and `alsoWrites` come from the rules (`chargedCostField.js`).
  - Every other cost field gets the same value, so the fields never disagree.
  - The Card costs section edits those rules (`games/ashenspire/content/settings/cards.json#balanceCardCharge`).