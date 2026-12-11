import test from 'node:test';
import assert from 'node:assert/strict';
import { HitEventPalette } from '../src/ui/hitEventPalette.js';

const FROST = 'frost';
const FIRE = 'fire';

const frostLayer = { palette: FROST, color: '#9ad' };

test('a damage event reads its palette from the recipient effect', () =>
{
    const event = {
        type: 'damageDealt',
        recipientEffect: frostLayer,
        recipientEffects: [frostLayer],
    };
    assert.equal(HitEventPalette(event), FROST);
});

test('the first layer answers when only the layer list is present', () =>
{
    const event = { type: 'damageDealt', recipientEffects: [frostLayer] };
    assert.equal(HitEventPalette(event), FROST);
});

test('a receipt palette wins and a bare event has none', () =>
{
    assert.equal(HitEventPalette({ palette: FIRE, recipientEffect: frostLayer }), FIRE);
    assert.equal(HitEventPalette({ type: 'damageDealt' }), undefined);
    assert.equal(HitEventPalette(null), undefined);
});
