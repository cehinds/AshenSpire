// A saved Card categories draft with the category mark off reaches the card faces, and the
// right edge then holds only marks that have their own setting.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    CardPresentationSigils,
    SetCardTypesPreview,
} from '../src/model/playingCard.js';
import { balanceCardTypes } from '../src/model/effectConfig.js';
import { WithoutHiddenCategoryMark } from '../src/model/cardTypeLook.js';
import { cardSideTags } from '../src/ui/components/cardTagSymbols.js';
import { CardIconRailRows } from '../src/ui/components/cardIconRail.js';
import FIXTURE from './fixtures/rail-category-flag.json' with { type: 'json' };

function railIconsOf(definition)
{
    const tags = definition.tags.map((id) => ({
        id,
        label: id,
        blurb: FIXTURE.tagLabels.blurb,
    }));
    const identity = CardPresentationSigils(definition);
    const sideTags = WithoutHiddenCategoryMark(cardSideTags({ tags }, definition), identity);
    return CardIconRailRows(sideTags).map((row) => row.iconId);
}

test(FIXTURE.title, () =>
{
    const shipped = structuredClone(balanceCardTypes);
    try
    {
        assert.ok(railIconsOf(FIXTURE.cards.guard).includes(FIXTURE.categoryIcon));
        SetCardTypesPreview({
            ...shipped,
            flagDefaults: {
                ...shipped.flagDefaults,
                ...FIXTURE.flagOffDefaults,
            },
        });
        assert.deepEqual(railIconsOf(FIXTURE.cards.guard), []);
        assert.ok(!railIconsOf(FIXTURE.cards.grit).includes(FIXTURE.categoryIcon));
    }
    finally
    {
        SetCardTypesPreview(shipped);
    }
});
