// The feature-ownership filter hides what an off feature owns and brings it back when the
// feature is on again. Cases are in tests/fixtures/feature-ownership/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NormalizeRegistry } from '../engine/core/features/featureState.js';
import {
    HiddenOwnedIds,
    OffOwnersOf,
    WithoutHiddenIds,
} from '../engine/core/features/featureOwnership.js';
import cases from './fixtures/feature-ownership/cases.json' with { type: 'json' };

const registry = NormalizeRegistry(cases.registry);

function sorted(ids)
{
    return [...ids].sort();
}

function sameId(item)
{
    return item;
}

for (const hiddenCase of cases.hidden)
{
    test([hiddenCase.game, cases.titles.hidden, hiddenCase.kind].join(cases.titles.joiner), () =>
    {
        const game = cases.games[hiddenCase.game];
        const hidden = HiddenOwnedIds(registry, game, hiddenCase.kind);
        assert.deepEqual(sorted(hidden), sorted(hiddenCase.ids));
    });
}

test(cases.titles.options, () =>
{
    const poiseOff = HiddenOwnedIds(registry, cases.games.poiseOff, cases.kinds.ops);
    const allOn = HiddenOwnedIds(registry, cases.games.allOn, cases.kinds.ops);
    const shownOff = WithoutHiddenIds(cases.options.ops, poiseOff, sameId);
    const shownOn = WithoutHiddenIds(cases.options.ops, allOn, sameId);
    assert.deepEqual(shownOff, cases.options.poiseOffShown);
    assert.deepEqual(shownOn, cases.options.allShown);
});

test(cases.titles.pure, () =>
{
    const before = structuredClone(cases.options.ops);
    const hidden = HiddenOwnedIds(registry, cases.games.poiseOff, cases.kinds.ops);
    WithoutHiddenIds(cases.options.ops, hidden, sameId);
    assert.deepEqual(cases.options.ops, before);
});

test(cases.titles.owners, () =>
{
    const owners = cases.owners;
    const names = OffOwnersOf(registry, cases.games[owners.game], owners.kind, owners.id);
    const none = OffOwnersOf(registry, cases.games[owners.onGame], owners.kind, owners.id);
    assert.deepEqual(names, owners.names);
    assert.deepEqual(none, owners.onNames);
});
