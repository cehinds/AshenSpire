// effectText renders card clauses from studioText/editorDock.json effectClauses templates.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');

test('TextFromEffects renders op, status, area, multi-hit, discard and keyword clauses', () =>
{
    assert.equal(
        TextFromEffects({
            id: 'test.slash',
            tags: ['targeting:area'],
            effects: [
                {
                    op: 'damage',
                    amount: 6,
                    hits: 2,
                },
                {
                    op: 'applyStatus',
                    status: 'bleed',
                    target: 'enemy',
                    stacks: 2,
                },
            ],
            keywords: ['exhaust'],
        }),
        'Deal {damage} damage 2 times to ALL enemies. Apply {bleed} Bleed to ALL enemies. Exhaust.',
    );

    assert.equal(
        TextFromEffects({
            id: 'test.barrier',
            effects: [
                {
                    op: 'applyStatus',
                    status: 'barrier',
                    target: 'self',
                    stacks: 2,
                },
                {
                    op: 'applyStatus',
                    status: 'ward',
                    target: 'self',
                    stacks: 3,
                },
                {
                    op: 'discard',
                    amount: 1,
                },
                {
                    op: 'discard',
                    amount: 2,
                },
            ],
        }),
        'Gain {barrier} Poise. Gain {ward} Ward. Discard 1 card. Discard 2 cards.',
    );
});

test('TextFromEffects numbers repeated tokens and falls back cleanly on unknown or empty ops', () =>
{
    assert.equal(
        TextFromEffects({
            id: 'test.double',
            effects: [
                {
                    op: 'damage',
                    amount: 4,
                },
                {
                    op: 'damage',
                    amount: 5,
                },
                {
                    op: 'customPulse',
                    amount: 3,
                },
                {
                    op: 'weird{amount}',
                    amount: 4,
                },
            ],
        }),
        'Deal {damage} damage. Deal {damage.2} damage. customPulse 3. weird{amount} 4.',
    );
    assert.equal(TextFromEffects({ id: 'test.empty', effects: [] }), 'No effect.');
});
