# Game content editor

Score Studio's Game content tab. Sections and fields live in `contentEditor.json`.
Words, class names and sizes live in `contentEditorUi.json`.
Adding a section or a field is a config edit; no code change is needed.

## Form kit (`formKit/`)

Shared parts any section can use from config. Every word they show is in
`contentEditorUi.json` under `formKit.text`; every class is under `formKit.classes`.

### Option sources

A source names a list in config. Fields use one as `from` (dropdown options),
`suggest` (text suggestions) or `tokens` (a token list).

- `{ "options": ["a", "b"] }`: a fixed list.
- `{ "file": "content/source/statuses.json" }`: the `id` of each item in that file.
  - `path`: a dot path inside the file to the list (default: the whole file).
  - `key`: which key of each item to list (default `id`).
  - An object instead of a list gives its keys; a list of strings gives the strings.
- `{ "section": "cards" }`: the ids another section lists (its `file`, `each` path and `keyField`).
- `{ "entry": "values" }`: keys or ids inside the entry being edited, read fresh each draw.
- `prefix` and `suffix` wrap every option.
  - `{ "entry": "values", "prefix": "{values.", "suffix": "}" }` gives `{values.damage}`.
- Code: `SourceOptions(source, { store, sections, entryValue })` in `optionSource.js`.

### Field types

- `select`: a dropdown.
  - `options`: a fixed list (unchanged behaviour), or `from`: a source.
  - With `from`, a stored value missing from the list still shows, marked red.
  - With `from` and `omitEmpty` or `allowEmpty`, a blank choice removes the key.
- `numberOrToken`: a number, or a token picked from `tokens`.
  - Anything else turns red and is not written.
  - A stored token missing from the list turns red.
- `wording`: text (`multiline` for a box) plus a token picker and a live preview.
  - `tokens`: the source the picker lists; picking one inserts it at the cursor.
  - `previewFrom`: dot path in the entry the preview fills tokens from (default: the entry).
  - `preview: false` hides the preview; `strictTokens: true` marks unlisted `{tokens}` red.
- `boolean`: a checkbox (`scalarRenderers.js`).
  - `default`: what a missing key means (`true` shows it ticked).
- `map`: name to value pairs; `valueType` renders each value.
  - `fixedKeys: true`: names show as text, with no add, rename or remove.
  - `keySuggest`: a source the name box suggests from.

### Section options

- `each` may name a list or an object; an object's keys become the entries.
- `listValues`: providers in `listValues.js` whose values `listValue` may name.
  - `testSwitches` gives `{testsOn}` and `{testsTotal}` for a `tests/registry.json` file.
- `fixedEntries: true`: entries are not game ids, so no Where used and no Delete.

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
- `entryValue()`: the entry being edited.
- `kit`, `problems`, `slots`: the kit config, this entry's problem scope, the drawn form's marks.
