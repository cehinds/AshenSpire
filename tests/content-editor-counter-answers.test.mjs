// The Counter stacks section: attack tags read from the CSV tag tree, and the Counters answer
// control that saves only `counter.answerAttackTags`, every other byte unchanged.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ParseCsvTable } from '../tools/score-studio/contentEditor/csvText.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    SourceItems,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-counter-answers.json', import.meta.url),
    TEXT_ENCODING,
));
const LABEL_COLUMN = 'label';
const CHANGE_EVENT = 'change';

function csvStore()
{
    return {
        Root: (file) =>
        {
            return file === FIXTURE.csvSource.file
                ? ParseCsvTable(FIXTURE.csvText)
                : undefined;
        },
    };
}

// The checkbox and words of each drawn line, All first.
function drawnLines(control)
{
    return control.children.map((line) =>
    {
        const [label, box] = line.children;
        return {
            label,
            box,
        };
    });
}

// Draws the control for `value`; a click writes through onChange and the refresh redraws.
function drawControl(renderers, value)
{
    const { field, items } = FIXTURE.control;
    const state = {
        value,
        written: [],
        control: null,
    };
    const context = {
        path: field.path,
        kit: UI_CONFIG.formKit,
        items: () => items,
        onChange: (next) =>
        {
            state.value = next;
            state.written.push(next);
        },
        refresh: () =>
        {
            state.control = renderers[field.type].Control(field, state.value, context);
        },
    };
    context.refresh();
    return state;
}

function lineIndex(click)
{
    const { items, allLine } = FIXTURE.control;
    return click === allLine
        ? 0
        : items.findIndex((entry) => entry.value === click) + 1;
}

function clickLine(state, click)
{
    const { box } = drawnLines(state.control)[lineIndex(click)];
    box.checked = !box.checked;
    box.dispatchEvent(new Event(CHANGE_EVENT));
}

test('the answers control ticks All minus except, or only, and writes each click', () =>
{
    const restore = installDom();
    try
    {
        const renderers = CreateFieldRenderers(UI_CONFIG);
        const state = drawControl(renderers, undefined);
        const lines = drawnLines(state.control);
        assert.deepEqual(lines.map((line) => line.label.textContent), FIXTURE.control.labels);
        assert.equal(lines[1].box.title, FIXTURE.control.firstOptionHint);
        assert.ok(lines.every((line) => line.box.checked));
        for (const step of FIXTURE.control.steps)
        {
            clickLine(state, step.click);
            assert.deepEqual(state.written.at(-1), step.writes, step.click);
            const shown = drawnLines(state.control).map((line) => line.box.checked);
            assert.deepEqual(shown, step.shows, step.click);
        }
    }
    finally
    {
        restore();
    }
});

test('a CSV source lists the rows its whereIn keeps, by id', () =>
{
    const context = {
        store: csvStore(),
        sections: [],
    };
    assert.deepEqual(SourceOptions(FIXTURE.csvSource, context), FIXTURE.csvOptions);
    const labels = Object.fromEntries(SourceItems(FIXTURE.csvSource, context).map((entry) =>
    {
        return [
            entry.value,
            entry.item[LABEL_COLUMN],
        ];
    }));
    assert.deepEqual(labels, FIXTURE.csvLabels);
});
