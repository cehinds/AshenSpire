// The blockList field type: kinds and settings come from a catalog file, a new block starts at
// the catalog's defaults, blocks reorder and remove. The catalog is a fixture, not the game's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import CASES from './fixtures/block-list.json' with { type: 'json' };
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import {
    ParamInputs,
    StepFor,
} from '../tools/score-studio/contentEditor/mechanics/featureForm.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const {
    field: FIELD,
    catalog: CATALOG,
    expect: EXPECT,
    names: NAMES,
    titles: TITLES,
    cases: SAMPLES,
} = CASES;
const [FIRST_KIND, SECOND_KIND, TINT_KIND] = Object.keys(CATALOG.kinds);

function ownClass(names)
{
    return names
        .split(NAMES.classSeparator)
        .find((name) => name.startsWith(NAMES.classPrefix));
}

function selectorOf(classes)
{
    return `${NAMES.selectorStart}${ownClass(classes)}`;
}

const ROW_SELECTOR = selectorOf(UI_CONFIG.classes.row);
const ADD_SELECTOR = selectorOf(UI_CONFIG.classes.addHead);
const REMOVE_SELECTOR = selectorOf(UI_CONFIG.classes.remove);
const MOVE_SELECTOR = selectorOf(UI_CONFIG.classes.move);
const ARIA_SELECTOR = `${NAMES.ariaSelectorStart}${NAMES.ariaLabel}${NAMES.ariaSelectorEnd}`;

function renderContext()
{
    const changes = [];
    const context = {
        path: NAMES.fieldPath,
        onChange: (value) => changes.push(structuredClone(value)),
        refresh: () =>
        {},
        listId: () => '',
        options: (source) => source.options ?? [],
        entryValue: () => ({}),
        root: () => CATALOG,
        kit: UI_CONFIG.formKit,
        problems: new FieldProblems().Scope(NAMES.fieldPath),
        slots: new ProblemSlots(UI_CONFIG.formKit),
    };
    return {
        changes,
        context,
    };
}

function draw(stored, run)
{
    const restore = installDom();
    try
    {
        const renderers = CreateFieldRenderers(UI_CONFIG);
        const { changes, context } = renderContext();
        const control = renderers[NAMES.rendererType].Control(FIELD, stored, context);
        run({
            control,
            changes,
        });
    }
    finally
    {
        restore();
    }
}

function labelled(control)
{
    const nodes = [...control.querySelectorAll(ARIA_SELECTOR)];
    return Object.fromEntries(nodes.map((node) => [node.getAttribute(NAMES.ariaLabel), node]));
}

function strengths(stored)
{
    return stored.map((block) => block[NAMES.strengthName]);
}

test(TITLES.typed, () =>
{
    const method = CATALOG.kinds[FIRST_KIND];
    const inputs = ParamInputs(method, FIELD.paramInputs, FIELD.defaultParamInput);
    assert.deepEqual(inputs.map((input) => input.name), EXPECT.firstKindParams);
    const [color, strength] = inputs;
    assert.equal(color.field.type, FIELD.paramInputs.color.type);
    assert.equal(strength.field.min, method.params[NAMES.strengthName].min);
    assert.equal(strength.field.max, method.params[NAMES.strengthName].max);
    assert.equal(strength.field.label, method.params[NAMES.strengthName].label);
});

test(TITLES.byParam, () =>
{
    const method = CATALOG.kinds[SECOND_KIND];
    const inputs = ParamInputs(method, FIELD.paramInputs, FIELD.defaultParamInput, {
        byParam: FIELD.paramInputsByParam,
        methodId: SECOND_KIND,
    });
    const axis = inputs.find((input) => input.name === NAMES.axisName);
    const byParamKey = [
        SECOND_KIND,
        NAMES.axisName,
    ].join(NAMES.byParamJoin);
    assert.equal(axis.field.type, FIELD.paramInputsByParam[byParamKey].type);
    const unknown = inputs.find((input) => input.name === NAMES.notesName);
    assert.equal(unknown.field.type, FIELD.defaultParamInput.type);
});

test(TITLES.defaults, () =>
{
    const fresh = StepFor(FIRST_KIND, CATALOG.kinds[FIRST_KIND], undefined, FIELD.methodKey);
    assert.deepEqual(fresh, EXPECT.newBlock);
    const switched = StepFor(
        SECOND_KIND,
        CATALOG.kinds[SECOND_KIND],
        SAMPLES.switchFrom,
        FIELD.methodKey,
    );
    assert.deepEqual(switched, EXPECT.switchedBlock);
});

test(TITLES.copied, () =>
{
    const first = StepFor(SECOND_KIND, CATALOG.kinds[SECOND_KIND], undefined, FIELD.methodKey);
    first[NAMES.notesName].push(EXPECT.copiedItem);
    const second = StepFor(SECOND_KIND, CATALOG.kinds[SECOND_KIND], undefined, FIELD.methodKey);
    assert.deepEqual(second[NAMES.notesName], EXPECT.notes);
});

test(TITLES.add, () =>
{
    const stored = structuredClone(SAMPLES.oneGlow);
    draw(stored, ({ control, changes }) =>
    {
        assert.equal(control.querySelectorAll(ROW_SELECTOR).length, stored.length);
        assert.ok(control.headAction.matches(ADD_SELECTOR));
        control.headAction.click();
        assert.deepEqual(stored.at(EXPECT.lastBlock), EXPECT.newBlock);
        assert.equal(changes.length, EXPECT.oneChange);
    });
});

test(TITLES.controls, () =>
{
    draw(structuredClone(SAMPLES.oneWobble), ({ control }) =>
    {
        const nodes = labelled(control);
        for (const [name, tag] of Object.entries(EXPECT.wobbleControls))
        {
            assert.equal(nodes[name].tagName, tag, name);
        }
    });
    draw(structuredClone(SAMPLES.oneGlow), ({ control }) =>
    {
        const strength = labelled(control)[NAMES.strengthName];
        assert.equal(strength.min, EXPECT.strengthLimits.min);
        assert.equal(strength.max, EXPECT.strengthLimits.max);
    });
});

test(TITLES.order, () =>
{
    const stored = structuredClone(SAMPLES.moving);
    draw(stored, ({ control }) =>
    {
        const moves = control.querySelectorAll(MOVE_SELECTOR);
        moves[EXPECT.moveFirstUp].click();
        assert.deepEqual(strengths(stored), EXPECT.afterFirstUp);
        moves[EXPECT.moveFirstDown].click();
        assert.deepEqual(strengths(stored), EXPECT.afterFirstDown);
        control.querySelectorAll(REMOVE_SELECTOR)[EXPECT.removeFirst].click();
        assert.deepEqual(strengths(stored), EXPECT.afterRemoveFirst);
    });
});

test(TITLES.kindPick, () =>
{
    const stored = structuredClone(SAMPLES.oneGlow);
    draw(stored, ({ control, changes }) =>
    {
        const select = control.querySelector(NAMES.kindSelector);
        select.value = SECOND_KIND;
        select.dispatchEvent(new Event(NAMES.changeEvent));
        assert.equal(changes.length, EXPECT.kindPickChanges);
        const [reported] = changes;
        assert.equal(reported[EXPECT.kindPickIndex][FIELD.methodKey], SECOND_KIND);
        assert.equal(stored[EXPECT.kindPickIndex][FIELD.methodKey], SECOND_KIND);
    });
});

test(TITLES.optional, () =>
{
    const stored = structuredClone(SAMPLES.oneTint);
    draw(stored, ({ control }) =>
    {
        const filter = labelled(control)[NAMES.filterName];
        filter.value = NAMES.blurText;
        filter.dispatchEvent(new Event(NAMES.inputEvent));
        assert.deepEqual(stored[EXPECT.kindPickIndex], EXPECT.typedTint);
        filter.value = NAMES.blank;
        filter.dispatchEvent(new Event(NAMES.inputEvent));
        assert.deepEqual(stored[EXPECT.kindPickIndex], EXPECT.blankedTint);
    });
    const fresh = StepFor(
        TINT_KIND,
        CATALOG.kinds[TINT_KIND],
        undefined,
        FIELD.methodKey,
    );
    assert.deepEqual(fresh, EXPECT.freshTint);
});
