import assert from 'node:assert/strict';
import test from 'node:test';
import { balance } from '../src/content/balance.js';
import { CardTrimFor } from '../src/ui/components/cardTrim.js';
import { GlobalCardArtSprites, CardArtRuleMatches } from '../src/ui/globalCardArtLayers.js';

test('one shared trim wins by priority and list order, with manual card trim taking precedence', () =>
{
    const [first, second, manual] = Object.keys(balance.illustratedCard.trims);
    const card = { type: 'spell', cardTags: ['test:moon'], effects: [] };
    const base = { target: 'trim', matchKind: 'tag', matchValue: 'test:moon' };
    const rules = [
        { ...base, trimId: first, zIndex: 2 },
        { ...base, trimId: second, zIndex: 2 },
        { ...base, trimId: first, zIndex: 1 },
        { ...base, trimId: first, zIndex: 4, enabled: false },
        { ...base, trimId: first, zIndex: 5, matchValue: 'test:other' },
        { ...base, trimId: 'fixture-missing-frame', zIndex: 7 },
    ];
    const registries = { cardArtLayers: { layers: rules } };
    assert.equal(CardTrimFor(card, registries).id, second);
    assert.equal(CardTrimFor({ ...card, art: { trim: manual } }, registries).id, manual);
    assert.equal(CardTrimFor({ ...card, cardTags: [] }, registries), null);
    assert.equal(CardTrimFor({ ...card, art: { trim: null } }, registries), null);
    assert.deepEqual(GlobalCardArtSprites(card, registries), []);
});

test('one matcher serves the native renderer and the Studio coverage count', () =>
{
    const def = { type: 'attack', cardTags: [{ id: 'fixture-tag' }],
        effects: [{ op: 'applyStatus', status: 'fixture-status' }] };
    for (const [matchKind, matchValue] of [
        ['default', ''], ['type', def.type], ['tag', def.cardTags[0].id],
        ['status', def.effects[0].status],
    ])
    {
        assert.equal(CardArtRuleMatches(def, { matchKind, matchValue }), true);
    }
    assert.equal(CardArtRuleMatches(def, { matchKind: 'tag', matchValue: 'other' }), false);
});
import { readFileSync } from 'node:fs';

test('shared status rules match real buildup and supported card effect fields', () =>
{
    const cards = JSON.parse(readFileSync(new URL('../content/source/cards/combatExpansionNewCards.json', import.meta.url)));
    const card = cards.find(row => row.effects?.some(effect => effect.op === 'buildup'));
    const status = card.effects.find(effect => effect.op === 'buildup').status;
    assert.equal(CardArtRuleMatches(card, { matchKind: 'status', matchValue: status }), true);
    assert.equal(CardArtRuleMatches({ effects: [], comboHook: { effects: [{ op: 'buildup', status }] } },
        { matchKind: 'status', matchValue: status }), true);
    assert.equal(CardArtRuleMatches({ effects: [], metadata: { effects: [{ op: 'buildup', status }] } },
        { matchKind: 'status', matchValue: status }), false);
});
