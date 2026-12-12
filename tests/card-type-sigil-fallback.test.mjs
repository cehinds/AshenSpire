// A card type defined only in config renders with its own face word and a mark from config.
import assert from 'node:assert/strict';
import test from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    CardPresentationSigils,
    SigilTypeOf,
    combatCardType,
} from '../src/model/playingCard.js';
import { cardSigilsHtml } from '../src/ui/components/combatSigilView.js';
import fixture from './fixtures/card-type-sigil-fallback.json' with { type: 'json' };

test(fixture.title, () =>
{
    for (const row of fixture.cases)
    {
        const def = {
            ...fixture.card,
            cardType: row.cardType,
        };
        const faceType = fixture.registry.types.find(type => type.id === row.cardType);
        const sigilType = SigilTypeOf(def, faceType.faceLabel, fixture.registry);
        assert.equal(sigilType.toLowerCase(), row.action, row.cardType);
    }
});

test(fixture.realTitle, () =>
{
    const registries = createRegistries(contentBundle);
    const def = {
        ...fixture.card,
        cardType: fixture.realCardType,
    };
    const sigils = CardPresentationSigils(def, { registries });
    const bandHtml = cardSigilsHtml(sigils);
    assert.ok(sigils.action);
    assert.equal(combatCardType(def), fixture.realFaceWord);
    const bandWord = [
        fixture.bandWord.before,
        fixture.realFaceWord,
        fixture.bandWord.after,
    ].join(fixture.noSeparator);
    assert.ok(bandHtml.includes(bandWord));
    assert.ok(!bandHtml.includes(fixture.forbiddenText));
});

test(fixture.missingDefault.title, () =>
{
    const { registry, cases } = fixture.missingDefault;
    for (const row of cases)
    {
        const def = {
            ...fixture.card,
            cardType: row.cardType,
        };
        const found = SigilTypeOf(def, row.faceWord, registry);
        assert.equal(found, row.expected, row.cardType);
    }
});
