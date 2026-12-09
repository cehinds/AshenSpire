# MG-F11.1 Studio panels from schemas

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Studio loads `games/<id>/game.json`, lists modules, and renders settings and content forms from `settings.schema.json` / component schemas.
- AC2 Field labels, groups, order and widgets come from schema annotations (`x-studio`), not code.
- AC3 Block Drop and Brick Break open and save in Studio; AshenSpire keeps all current panels.

Model: Sonnet. Sessions: 5–8. Switch: `panels.<module>` (`legacy` | `schema`).

### Goal

Studio renders settings and content forms from module schemas. A new game needs no new Studio code.

### Design

Schema annotations (`x-studio`) on any JSON-schema property:

```json
{
    "gravityTable": {
        "type": "array",
        "items": { "type": "integer", "minimum": 1 },
        "x-studio": {
            "label": "Gravity (ticks per row) by level",
            "group": "Speed",
            "order": 10,
            "widget": "numberList",
            "help": "Lower is faster."
        }
    }
}
```

Widgets (`tools/score-studio/studio/workspace/schemaForm/widgets/`): `number`, `integer`, `text`, `toggle`,
`select` (enum), `numberList`, `objectList` (table), `color`, `assetRef`, `ref` (id of another record).

Form renderer:

```js
/**
 * Builds an editable form for one schema and value.
 * @param {object} schema JSON schema with x-studio annotations.
 * @param {object} value Current value.
 * @param {(nextValue: object) => void} onChange Called with the whole latest value (never mutated).
 * @returns {HTMLElement} The form element.
 */
export function BuildSchemaForm(schema, value, onChange)
{
    const fields = readFields(schema);
    const groups = groupFields(fields);
    const form = createFormShell();
    let currentValue = value;

    const changeField = (fieldKey, fieldValue) =>
    {
        currentValue = { ...currentValue, [fieldKey]: fieldValue };
        onChange(currentValue);
    };

    for (const group of groups)
    {
        const section = buildGroupSection(group.title);

        for (const field of group.fields)
        {
            const widget = WIDGETS[field.widget];
            const element = widget.Build(
                field,
                value[field.key],
                fieldValue => changeField(
                    field.key,
                    fieldValue,
                ),
            );

            section.append(element);
        }

        form.append(section);
    }

    return form;
}
```

Every edit becomes a bus command (`studio.setSetting { module, path, value }`) so undo, agents and logs all work.

### Steps

1. Define `x-studio` in `engine/contracts/studio-annotations.schema.json`.
2. Build widgets one per commit, each with a test (DOM via the existing browser-test setup).
   Form test: edit two fields in a row; the second `onChange` value keeps the first edit.
3. Add the game picker: Studio reads a game list route added to the `/__content/` API; project files are per game (`score-studio-projects.mjs`).
4. Annotate the `grid`, `score`, `lives` and `physics-lite` settings schemas; check that Brick Break's settings edit in Studio.
5. `studio-coverage.mjs`: every module setting has a surface (schema form counts).

### Acceptance

```
npm run test:studio:workflows
node tools/studio-coverage.mjs --check
```
