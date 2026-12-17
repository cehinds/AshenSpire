// A Card categories draft is laid over the shipped defaults, so a missing flagDefaults or flag
// never leaves a card face without its defaults.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/studioStorageGlobal.mjs';
import './helpers/locationGlobal.mjs';
import FIXTURE from './fixtures/card-types-draft-merge.json' with { type: 'json' };

const { MergedCardTypesDraft } = await import('../tools/score-studio/studio/liveCardTypes.js');
const { ShippedCardTypes, SetCardTypesPreview } = await import(
    '../tools/score-studio/engineAdapter.js'
);
const { balanceCardTypes } = await import('../src/model/effectConfig.js');
const { CardTypeLook } = await import('../src/model/cardTypeLook.js');

test(FIXTURE.title, () =>
{
    const shipped = structuredClone(ShippedCardTypes());
    try
    {
        const bare = MergedCardTypesDraft(JSON.stringify(FIXTURE.noFlagDefaults));
        assert.equal(bare.flagDefaults[FIXTURE.flag], shipped.flagDefaults[FIXTURE.flag]);
        const partial = MergedCardTypesDraft(JSON.stringify(FIXTURE.partialFlagDefaults));
        assert.equal(partial.flagDefaults[FIXTURE.ownFlag], FIXTURE.ownFlagValue);
        assert.equal(partial.flagDefaults[FIXTURE.flag], shipped.flagDefaults[FIXTURE.flag]);
        SetCardTypesPreview(bare);
        assert.doesNotThrow(() => CardTypeLook(undefined, balanceCardTypes.flagDefaults));
    }
    finally
    {
        SetCardTypesPreview(shipped);
    }
});
