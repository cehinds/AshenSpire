// The Studio condition editor: a recursive all/any predicate editor shared by the modifiers field
// and the reactionGrants field. Edits keep nested groups and every untouched sibling.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    BlankLeaf,
    ChangeKind,
    KindChoices,
    ReplaceChild,
} from '../tools/score-studio/contentEditor/formKit/predicateModel.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-predicate-editor.json', import.meta.url),
    'utf8',
));
const INPUT_EVENT = 'input';
const CHANGE_EVENT = 'change';
const MODIFIER_CONTEXT = 'modifier';
const CARDS_CONTEXT = 'grantCards';

function withControl(value, run)
{
    const restore = installDom();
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
        run({ control, changes });
    }
    finally
    {
        restore();
    }
}

const byClass = (control, className) => control.querySelectorAll(`.${className}`);
const fire = (element, type) => element.dispatchEvent(new Event(type));
const lastIf = (changes) => changes.at(-1)[0].if;

test('editing one tag of an all group keeps the group and its sibling', () =>
{
    withControl(FIXTURE.greatSword, ({ control, changes }) =>
    {
        const inputs = byClass(control, FIXTURE.classes.paramInput);
        assert.deepEqual(inputs.map((input) => input.value), ['physical', 'martial']);
        inputs[1].value = FIXTURE.editedTag;
        fire(inputs[1], INPUT_EVENT);
        const expected = structuredClone(FIXTURE.greatSword[0].if);
        expected.preds[1].tag = FIXTURE.editedTag;
        assert.deepEqual(lastIf(changes), expected);
    });
});

test('two edits in a row both survive: the editor reads the tree fresh each time', () =>
{
    withControl(FIXTURE.greatSword, ({ control, changes }) =>
    {
        const [first, second] = byClass(control, FIXTURE.classes.paramInput);
        first.value = FIXTURE.editedTag;
        fire(first, INPUT_EVENT);
        second.value = FIXTURE.editedTag;
        fire(second, INPUT_EVENT);
        assert.deepEqual(
            lastIf(changes).preds.map((row) => row.tag),
            [FIXTURE.editedTag, FIXTURE.editedTag],
        );
    });
});

test('add and remove change the group, and removing the last child drops the condition', () =>
{
    withControl(FIXTURE.greatSword, ({ control, changes }) =>
    {
        byClass(control, FIXTURE.classes.add)[0].click();
        assert.deepEqual(lastIf(changes).preds.at(-1), BlankLeaf('cardTagIs'));
        for (let count = 0; count < 3; count += 1)
        {
            byClass(control, FIXTURE.classes.remove)[0].click();
        }
        assert.equal('if' in changes.at(-1)[0], false);
    });
});

test('switching a group between all and any keeps its children', () =>
{
    withControl(FIXTURE.greatSword, ({ control, changes }) =>
    {
        const select = byClass(control, FIXTURE.classes.kindSelect)[0];
        select.value = 'any';
        fire(select, CHANGE_EVENT);
        assert.deepEqual(lastIf(changes), { ...FIXTURE.greatSword[0].if, p: 'any' });
    });
});

test('groups nest: a nested any inside an all edits in place', () =>
{
    const modifiers = [{ target: 'calc.outgoingDamage', delta: 1, if: FIXTURE.nested }];
    withControl(modifiers, ({ control, changes }) =>
    {
        const inputs = byClass(control, FIXTURE.classes.paramInput);
        assert.deepEqual(inputs.map((input) => input.value), ['defend', 'physical', 'attack']);
        inputs[2].value = FIXTURE.nestedEditedType;
        fire(inputs[2], INPUT_EVENT);
        const expected = structuredClone(FIXTURE.nested);
        expected.preds[1].preds[1].type = FIXTURE.nestedEditedType;
        assert.deepEqual(lastIf(changes), expected);
    });
});

test('the model wraps a leaf into a group and unwraps a group to its matching child', () =>
{
    const leaf = { p: 'cardTagIs', tag: 'physical' };
    const wrapped = ChangeKind(leaf, 'all', MODIFIER_CONTEXT);
    assert.deepEqual(wrapped, { p: 'all', preds: [leaf] });
    assert.deepEqual(ChangeKind(wrapped, 'cardTagIs', MODIFIER_CONTEXT), leaf);
    assert.equal(ChangeKind(wrapped, '', MODIFIER_CONTEXT), undefined);
    assert.equal(ReplaceChild(wrapped, 0, undefined), undefined);
});

test('a context offers only its own kinds, and keeps an unlisted kind a row already has', () =>
{
    const cards = KindChoices(CARDS_CONTEXT, '').map((choice) => choice.value);
    assert.equal(cards.includes('inStance'), false);
    assert.equal(cards.includes(''), false);
    const kept = KindChoices(CARDS_CONTEXT, FIXTURE.unlistedKind).map((choice) => choice.value);
    assert.equal(kept[0], FIXTURE.unlistedKind);
});
