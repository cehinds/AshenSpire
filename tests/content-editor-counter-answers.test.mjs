// The Counter stacks section: attack tags read from the CSV tag tree, and the Counters answer
// control that saves only `counter.answerAttackTags`, every other byte unchanged.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ParseCsvTable } from '../tools/score-studio/contentEditor/csvText.js';
import {
    SourceItems,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-counter-answers.json', import.meta.url),
    TEXT_ENCODING,
));
const LABEL_COLUMN = 'label';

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
