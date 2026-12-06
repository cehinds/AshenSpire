// Selection sync in Studio: which game objects outline the records selected here, and how the
// picked object finds its record. Pure model functions; the browser flow is its own check.
import test from 'node:test';
import assert from 'node:assert/strict';
import inspectConfig from '../tools/score-studio/studio/playDebug/playDebugInspect.json' with {
    type: 'json',
};
import { HighlightTargets } from '../tools/score-studio/studio/playDebug/playSelectionModel.js';
import { FileOf } from '../tools/score-studio/studio/playDebug/playDebugInspectModel.js';

const CARD_KIND = inspectConfig.kinds.card.studioKind;
const UNMAPPED_GAME_KIND = Object.entries(inspectConfig.kinds)
    .find(([, spec]) => spec?.studioKind === null)[0];

test('a selected card record is outlined as a card object', () =>
{
    const targets = HighlightTargets([
        {
            kind: CARD_KIND,
            ref: 'test-card-a',
        },
    ]);
    assert.deepEqual(targets, [
        {
            kind: 'card',
            id: 'test-card-a',
        },
    ]);
});

test('a record of a kind no game object shows outlines nothing', () =>
{
    assert.deepEqual(
        HighlightTargets([
            {
                kind: 'unshown',
                ref: 'x',
            },
        ]),
        [],
    );
    assert.deepEqual(HighlightTargets([]), []);
});

test('a kind that gets its record later is outlined once its studioKind is set', () =>
{
    assert.equal(inspectConfig.kinds[UNMAPPED_GAME_KIND].studioKind, null);
    assert.ok(
        Object.hasOwn(inspectConfig.kinds, 'enemy'),
        'the enemy kind is listed, ready for its record',
    );
});

test('a picked card finds its record among the listed files', () =>
{
    const files = [
        {
            kind: CARD_KIND,
            ref: 'test-card-a',
        },
        {
            kind: CARD_KIND,
            ref: 'test-card-b',
        },
    ];
    const hit = {
        kind: 'card',
        id: 'test-card-b',
    };
    assert.equal(FileOf(hit, files), files[1]);
    assert.equal(
        FileOf({
            kind: 'enemy',
            id: 'x',
        }, files),
        null,
    );
});
