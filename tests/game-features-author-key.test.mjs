// A game.json (or project overlay) with the features key resolves; the key is a contract flow key.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/game-features-author-key.json' with { type: 'json' };
import game from '../games/ashenspire/game.json' with { type: 'json' };
import { resolveGameAuthor } from '../engine/kernel/gameConfig.js';
import { loadGameProfileCatalog } from '../tools/game-config.mjs';

test(cases.testName, () =>
{
    const catalog = loadGameProfileCatalog();
    const withFeatures = {
        ...game,
        [cases.featuresKey]: cases.featuresValue,
    };
    const { [cases.featuresKey]: dropped, ...withoutFeatures } = game;

    assert.deepEqual(
        resolveGameAuthor(withFeatures, catalog),
        resolveGameAuthor(withoutFeatures, catalog),
    );
});
