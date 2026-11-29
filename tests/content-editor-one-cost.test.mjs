// The Content tab card form edits one cost, and saving it writes every paired cost key equal.
// Field and card come from contentEditor.json and tests/fixtures/content-editor-one-cost.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { CloneJson, ParseFieldInput } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-one-cost.json', import.meta.url),
    'utf8',
));
const CARD_FIELDS = EDITOR_CONFIG.fieldSets[FIXTURE.fieldSet];
const COST_FIELD = CARD_FIELDS.find((field) => field.path === FIXTURE.editedPath);
const NUMBER_FIELD = 'number';
const CARD_FILE = 'cards.json';

// A section holding one selected card, so ApplyField runs as the form's input does.
function sectionWith(card)
{
    const changedFiles = [];
    const section = {
        selected: {
            file: CARD_FILE,
            Read: () => card,
        },
        store: {
            MarkChanged: (file) => changedFiles.push(file),
        },
        AfterChange: () => {},
    };
    return {
        section,
        changedFiles,
    };
}

function applyCost(card, value)
{
    const { section, changedFiles } = sectionWith(card);
    ContentSection.prototype.ApplyField.call(section, COST_FIELD, value);
    return changedFiles;
}

test('the card form shows one cost field for the paired cost keys', () =>
{
    const costFields = CARD_FIELDS.filter((field) => FIXTURE.pairedPaths.includes(field.path));
    assert.deepEqual(costFields, [COST_FIELD]);
    const writtenPaths = [
        COST_FIELD.path,
        ...COST_FIELD.alsoWrites,
    ];
    assert.deepEqual(writtenPaths.toSorted(), FIXTURE.pairedPaths.toSorted());
});

test('saving a new SP cost writes staminaCost and cost equal', () =>
{
    const card = CloneJson(FIXTURE.card);
    const changedFiles = applyCost(card, FIXTURE.newValue);
    FIXTURE.pairedPaths.forEach((path) => assert.equal(card[path], FIXTURE.newValue, path));
    assert.deepEqual(changedFiles, [CARD_FILE]);
});

test('clearing the SP cost removes both keys rather than leaving them apart', () =>
{
    const card = CloneJson(FIXTURE.card);
    applyCost(card, ParseFieldInput(NUMBER_FIELD, FIXTURE.clearedText));
    FIXTURE.pairedPaths.forEach((path) => assert.equal(path in card, false, path));
    assert.equal(card.manaCost, FIXTURE.card.manaCost);
});
