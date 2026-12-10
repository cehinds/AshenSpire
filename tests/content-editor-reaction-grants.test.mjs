// The reactionGrants Studio field: rows of card condition, state condition and note, shared by the
// Relics, Equipment and Player classes sections through one field-set include.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { entityModifiers } from '../src/content/generated/entityModifiers.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-reaction-grants.json', import.meta.url),
    'utf8',
));
const INPUT_EVENT = 'input';
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const grantsField = (section) => section.fields.find((field) => field.path === FIXTURE.fieldPath);

function withControl(value, run)
{
    const restore = installDom();
    try
    {
        const changes = [];
        const context = {
            path: FIXTURE.fieldPath,
            onChange: (next) => changes.push(next),
            refresh: () => {},
            options: () => [],
        };
        const field = grantsField(SECTIONS.find((section) => section.id === 'relics'));
        const control = CreateFieldRenderers(UI_CONFIG)[field.type]
            .Control(field, structuredClone(value), context);
        run({ control, changes });
    }
    finally
    {
        restore();
    }
}

const byClass = (control, className) => control.querySelectorAll(`.${className}`);

test('Relics, Equipment and Player classes each offer the reactionGrants field', () =>
{
    for (const id of FIXTURE.sectionsWithField)
    {
        const field = grantsField(SECTIONS.find((section) => section.id === id));
        assert.equal(field?.type, FIXTURE.fieldType, id);
    }
});

test('the field writes the same keys the engine reads', () =>
{
    const field = grantsField(SECTIONS.find((section) => section.id === 'relics'));
    assert.equal(field.path, entityModifiers.reactionGrants.field);
    assert.equal(field.cardsKey, entityModifiers.reactionGrants.cardsKey);
    assert.equal(field.conditionKey, entityModifiers.reactionGrants.conditionKey);
});

test('editing the stance, a nested card tag and the note keeps every other part', () =>
{
    withControl(FIXTURE.grants, ({ control, changes }) =>
    {
        const params = byClass(control, FIXTURE.classes.paramInput);
        assert.deepEqual(params.map((input) => input.value), ['maneuver:defend', 'skill', 'defend']);
        params[2].value = FIXTURE.editedStance;
        params[2].dispatchEvent(new Event(INPUT_EVENT));
        params[0].value = FIXTURE.editedTag;
        params[0].dispatchEvent(new Event(INPUT_EVENT));
        const note = byClass(control, FIXTURE.classes.note)[0];
        note.value = FIXTURE.editedNote;
        note.dispatchEvent(new Event(INPUT_EVENT));
        const expected = structuredClone(FIXTURE.grants);
        expected[0].if.stance = FIXTURE.editedStance;
        expected[0].cards.preds[0].tag = FIXTURE.editedTag;
        expected[0].$note = FIXTURE.editedNote;
        assert.deepEqual(changes.at(-1), expected);
    });
});

test('adding a grant starts with a blank card condition and removing the last one clears the key', () =>
{
    withControl([], ({ control, changes }) =>
    {
        byClass(control, FIXTURE.classes.add)[0].click();
        assert.deepEqual(changes.at(-1), [{ cards: { p: 'cardTagIs', tag: '' } }]);
    });
    withControl(FIXTURE.grants, ({ control, changes }) =>
    {
        byClass(control, FIXTURE.classes.remove).at(-1).click();
        assert.equal(changes.at(-1), undefined);
    });
});
