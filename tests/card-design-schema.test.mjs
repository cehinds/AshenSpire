import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMAS } from '../src/model/schemas.js';
import { walkSchema } from '../src/model/validate/schemaWalk.js';
import { StudioCardChanges } from '../tools/score-studio/packCardChanges.js';
import { MergePackCards, PackCardDataProblem } from '../tools/score-studio-pack-cards.mjs';

test('card design fields validate and survive the Studio card save merge', () =>
{
    const art = {
        trim: null,
        layout: { rules: { x: 9, custom: 'kept' } },
        layers: {
            added: { custom1: 'someArt' },
            locked: { custom1: 0 },
            transforms: { custom1: { x: 3, rotation: 10, custom: 'kept' } },
            assets: {}, hidden: [], order: ['custom1'],
        },
    };
    const errors = [];
    walkSchema(art, SCHEMAS.card.fields.art, 'card.art', { ids: {}, err: (path, message) => errors.push({ path, message }) });
    assert.deepEqual(errors, []);
    const original = { id: 'core.probe', name: 'Probe', art: { variant: 1 }, other: 'keep' };
    const edited = { ...original, art, _edited: true };
    const changes = StudioCardChanges([edited], () => original);
    const data = { cards: changes, removedCardIds: [] };
    assert.equal(PackCardDataProblem(data), null);
    const saved = MergePackCards([original], data)[0];
    assert.deepEqual(saved.art, art);
    assert.equal(saved.other, 'keep');
});
