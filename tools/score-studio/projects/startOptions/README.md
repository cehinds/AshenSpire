# Start options

The New project dialog's "Start from" choices. One JSON file per option; `startOptions.json` lists
them. The shape is checked against `startOption.schema.json`.

To add an option: drop a file here and add its name to `options` in `startOptions.json`.

## Fields

- `id`: lowercase letters, digits and dashes. Required.
- `label`: the words on the radio. Or `labelKey`, a Studio text key. Default: the id.
- `hint`: the hover text. Or `hintKey`. Default: none.
- `order`: where it sits in the list, lowest first. Default: last.
- `default`: true for the choice that starts checked. Default: false.
- `snapshot`: the recipe. Required.
  - `base`: `game` (the workspace as it is, or the shipped game when something is cleared) or
    `snapshot` (a stored project snapshot, given in `snapshot.snapshot`).
  - `clear`: what to drop, from `cards`, `decks`, `loadouts`, `characters`, `classes`, `items`.

## Minimal example

```json
{ "id": "no-decks", "snapshot": { "base": "game", "clear": ["decks"] } }
```

A file that holds only the recipe (`{ "base": "game", "clear": ["decks"] }`) also loads; its id
comes from the file name.
