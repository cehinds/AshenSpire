// tests/mg-parity.test.mjs - the AshenSpire parity suite: seeded headless runs replay to a hash.
// Every value is data in tools/mg/parityConfig.json and tests/fixtures/parity/.

import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../tools/mg/parityConfig.json' with { type: 'json' };
import canonical from './fixtures/parity/canonical.json' with { type: 'json' };
import { CanonicalJson, HashState } from '../tools/mg/parity.js';

test(config.testName.sortedKeys, () =>
{
    assert.equal(
        HashState(canonical.keysAscending),
        HashState(canonical.keysDescending),
    );
});

test(config.testName.canonicalText, () =>
{
    assert.equal(
        CanonicalJson(canonical.nested),
        canonical.nestedExpected,
    );
});

test(config.testName.arrayOrder, () =>
{
    assert.notEqual(
        HashState(canonical.arrayForward),
        HashState(canonical.arrayReverse),
    );
});
