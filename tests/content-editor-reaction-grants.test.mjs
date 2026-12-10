// The reactionGrants Studio field: dense rows of card condition, state condition and note, shared
// by the Relics, Equipment and Player classes sections through one field-set include.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { LoadInspectorParts } from '../tools/score-studio/contentEditor/formKit/inspectorParts.js';
import { entityModifiers } from '../src/content/generated/entityModifiers.js';
import FIXTURE from './fixtures/content-editor-reaction-grants.json' with { type: 'json' };
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';
import { MemoryStorage } from './helpers/studioStorage.mjs';

const { titles, classes } = FIXTURE;
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const grantsField = (section) => section.fields.find((field) => field.path.split('.').pop() === FIXTURE.fieldPath);
const sectionById = (id) => SECTIONS.find((section) => section.id === id);

async function withControl(value, run)
{
    globalThis.localStorage ??= MemoryStorage();
    globalThis.location ??= FIXTURE.location;
    const restore = installDom();
    document.addEventListener ??= () => undefined;
    try
    {
        const changes = [];
        const context = {
            path: FIXTURE.fieldPath,
            onChange: (next) => changes.push(next),
            refresh: () => {},
            options: () => [],
        };
        const field = grantsField(sectionById(FIXTURE.sectionsWithField[0]));
        const control = CreateFieldRenderers(UI_CONFIG)[field.type]
            .Control(field, structuredClone(value), context);
        await LoadInspectorParts();
        run({ control, changes });
    }
    finally
    {
        restore();
    }
}

const byClass = (control, className) => control.querySelectorAll(FIXTURE.dot + className);

test(titles.sections, () =>
{
    for (const id of FIXTURE.sectionsWithField)
    {
        assert.equal(grantsField(sectionById(id))?.type, FIXTURE.fieldType, id);
    }
});

test(titles.keys, () =>
{
    const field = grantsField(sectionById(FIXTURE.sectionsWithField[0]));
    assert.equal(field.path, entityModifiers.reactionGrants.field);
    assert.equal(field.cardsKey, entityModifiers.reactionGrants.cardsKey);
    assert.equal(field.conditionKey, entityModifiers.reactionGrants.conditionKey);
});

test(titles.dense, async () =>
{
    await withControl(FIXTURE.grants, ({ control }) =>
    {
        assert.equal(byClass(control, classes.row).length, FIXTURE.rowCount);
        assert.deepEqual(
            byClass(control, classes.param).map((chip) => chip.textContent),
            FIXTURE.paramLabels,
        );
        assert.equal(byClass(control, classes.note)[0].value, FIXTURE.grants[0].$note);
        assert.equal(control.querySelectorAll(FIXTURE.legacyControls).length, 0);
    });
});

test(titles.editNote, async () =>
{
    await withControl(FIXTURE.grants, ({ control, changes }) =>
    {
        const note = byClass(control, classes.note)[0];
        note.value = FIXTURE.editedNote;
        note.dispatchEvent(new Event(FIXTURE.inputEvent));
        const expected = structuredClone(FIXTURE.grants);
        expected[0].$note = FIXTURE.editedNote;
        assert.deepEqual(changes.at(-1), expected);
    });
});

test(titles.removeState, async () =>
{
    await withControl(FIXTURE.grants, ({ control, changes }) =>
    {
        const stateRows = byClass(control, classes.children)[FIXTURE.stateIndex];
        byClass(stateRows, classes.remove)[0].click();
        const expected = structuredClone(FIXTURE.grants);
        delete expected[0].if;
        assert.deepEqual(changes.at(-1), expected);
    });
});

test(titles.removeCard, async () =>
{
    await withControl(FIXTURE.grants, ({ control, changes }) =>
    {
        const cardRows = byClass(control, classes.children)[0];
        byClass(cardRows, classes.remove).at(-1).click();
        const expected = structuredClone(FIXTURE.grants);
        expected[0].cards.preds.pop();
        assert.deepEqual(changes.at(-1), expected);
    });
});

test(titles.addAndRemove, async () =>
{
    await withControl([], ({ control, changes }) =>
    {
        byClass(control, classes.addLink)[0].click();
        assert.deepEqual(changes.at(-1), FIXTURE.blankGrants);
    });
    await withControl(FIXTURE.grants, ({ control, changes }) =>
    {
        byClass(control, classes.remove)[0].click();
        assert.equal(changes.at(-1), undefined);
    });
});
