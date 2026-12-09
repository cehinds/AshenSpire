// Contest and Shocked rolls sum the attributes these lists name; a retired id would always add 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/retired-attribute-heir.json' with { type: 'json' };
import { ActiveAttributeIds } from '../src/model/attributeCatalog.js';
import { contestRules } from '../src/engine/contest.js';
import { lightningRules } from '../src/engine/elementRules.js';

const { names } = fixture;

const LIVE = new Set(ActiveAttributeIds());

test(names.contestsLive, () =>
{
    const rules = contestRules();
    const lightning = lightningRules();
    const named = [
        ...Object.values(rules).flatMap((side) => [...(side?.attacker || []), ...(side?.defender || [])]),
        ...lightning.shockAttacker,
        ...lightning.shockDefender,
    ];
    assert.deepEqual(named.filter((id) => !LIVE.has(id)), []);
});

