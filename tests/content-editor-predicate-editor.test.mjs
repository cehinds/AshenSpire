// The Studio condition rows: nested all/any conditions round-trip through the card inspector's
// dense rows shared by the modifiers field and the reactionGrants field. Names and cases are data.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    BlankLeaf,
    ChangeKind,
    KindChoices,
    ReplaceChild,
    SetParam,
} from '../tools/score-studio/studio/workspace/inspector/conditionModel.js';
import FIXTURE from './fixtures/content-editor-predicate-editor.json' with { type: 'json' };
import { LoadInspectorParts } from '../tools/score-studio/contentEditor/formKit/inspectorParts.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';
import { MemoryStorage } from './helpers/studioStorage.mjs';

const { titles, classes } = FIXTURE;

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
            path: FIXTURE.field.path,
            onChange: (next) => changes.push(next),
            refresh: () => {},
            options: () => [],
        };
        const renderers = CreateFieldRenderers(UI_CONFIG);
        const control = renderers.modifiers.Control(FIXTURE.field, structuredClone(value), context);
        await LoadInspectorParts();
        run({ control, changes });
    }
    finally
    {
        restore();
    }
}

const byClass = (control, className) => control.querySelectorAll(FIXTURE.dot + className);
const lastIf = (changes) => changes.at(-1)[0].if;
const labelsOf = (nodes) => nodes.map((node) => node.textContent);

test(titles.dense, async () =>
{
    await withControl(FIXTURE.allOfTwo, ({ control }) =>
    {
        assert.equal(byClass(control, classes.row).length, FIXTURE.rowCounts.allOfTwo);
        assert.equal(byClass(control, classes.children).length, FIXTURE.rowCounts.allOfTwoChildren);
        assert.deepEqual(labelsOf(byClass(control, classes.param)), FIXTURE.paramLabels.allOfTwo);
        assert.equal(byClass(control, classes.legacyBar).length, 0);
        assert.equal(control.querySelectorAll(FIXTURE.legacyControls).length, 0);
    });
});

test(titles.removeLeaf, async () =>
{
    await withControl(FIXTURE.allOfTwo, ({ control, changes }) =>
    {
        const conditionRows = byClass(control, classes.children)[0];
        byClass(conditionRows, classes.remove).at(-1).click();
        const expected = structuredClone(FIXTURE.allOfTwo[0].if);
        expected.preds.pop();
        assert.deepEqual(lastIf(changes), expected);
    });
});

test(titles.removeLast, async () =>
{
    await withControl(FIXTURE.single, ({ control, changes }) =>
    {
        byClass(byClass(control, classes.children)[0], classes.remove)[0].click();
        assert.equal(classes.condition in changes.at(-1)[0], false);
    });
});

test(titles.addChild, async () =>
{
    await withControl(FIXTURE.allOfTwo, ({ control, changes }) =>
    {
        const conditionRows = byClass(control, classes.children)[0];
        byClass(conditionRows, classes.addChild)[0].click();
        const added = lastIf(changes).preds.at(-1);
        assert.deepEqual(added, BlankLeaf(FIXTURE.allOfTwo[0].if.preds.at(-1).p));
        assert.deepEqual(lastIf(changes).preds.slice(0, -1), FIXTURE.allOfTwo[0].if.preds);
    });
});

test(titles.nestedRows, async () =>
{
    const modifiers = [{ ...FIXTURE.single[0], if: FIXTURE.nested }];
    await withControl(modifiers, ({ control }) =>
    {
        assert.equal(byClass(control, classes.children).length, FIXTURE.rowCounts.nestedGroups);
        assert.deepEqual(labelsOf(byClass(control, classes.param)), FIXTURE.paramLabels.nested);
    });
});

test(titles.modelEdits, async () =>
{
    const nested = structuredClone(FIXTURE.nested);
    const edited = SetParam(nested.preds[1].preds[1], FIXTURE.nestedKey, FIXTURE.nestedEditedValue);
    const replaced = ReplaceChild(nested.preds[1], 1, edited);
    nested.preds[1] = replaced;
    const expected = structuredClone(FIXTURE.nested);
    expected.preds[1].preds[1][FIXTURE.nestedKey] = FIXTURE.nestedEditedValue;
    assert.deepEqual(nested, expected);
});

test(titles.wrap, async () =>
{
    const leaf = FIXTURE.leaf;
    const wrapped = ChangeKind(leaf, FIXTURE.groupKind, FIXTURE.context);
    assert.deepEqual(wrapped, { p: FIXTURE.groupKind, preds: [leaf] });
    assert.deepEqual(ChangeKind(wrapped, leaf.p, FIXTURE.context), leaf);
    assert.equal(ChangeKind(wrapped, FIXTURE.noKind, FIXTURE.context), undefined);
    assert.equal(ReplaceChild(wrapped, 0, undefined), undefined);
});

test(titles.wrapLeaf, async () =>
{
    await withControl(FIXTURE.single, ({ control, changes }) =>
    {
        byClass(byClass(control, classes.children)[0], classes.addChild)[0].click();
        const only = FIXTURE.single[0].if;
        assert.deepEqual(lastIf(changes), { p: FIXTURE.groupKind, preds: [only, BlankLeaf(only.p)] });
    });
});

test(titles.incomplete, async () =>
{
    await withControl(FIXTURE.blankTag, ({ control }) =>
    {
        assert.equal(byClass(control, classes.incomplete).length, 1);
        assert.equal(byClass(control, classes.placeholder).length, 1);
    });
    await withControl(FIXTURE.single, ({ control }) =>
    {
        assert.equal(byClass(control, classes.incomplete).length, 0);
    });
});

test(titles.contexts, async () =>
{
    const cards = KindChoices(FIXTURE.cardsContext, FIXTURE.noKind).map((choice) => choice.value);
    assert.equal(cards.includes(FIXTURE.stateKind), false);
    assert.equal(cards.includes(FIXTURE.noKind), false);
    const kept = KindChoices(FIXTURE.cardsContext, FIXTURE.unlistedKind);
    assert.equal(kept[0].value, FIXTURE.unlistedKind);
});
