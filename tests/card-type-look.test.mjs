// A card type's footer mark, right-edge marks and tint come from its flags.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    CardTypeLook,
    SigilTypeOf,
} from '../src/model/playingCard.js';
import {
    FaceTintAttribute,
    FaceTintStyle,
} from '../src/ui/components/tokenStyle.js';
import { cardSigilsHtml } from '../src/ui/components/combatSigilView.js';
import fixture from './fixtures/card-type-look.json' with { type: 'json' };

function registryOf(...rows)
{
    return {
        flagDefaults: fixture.defaults,
        types: rows,
    };
}

test(fixture.title, () =>
{
    const look = CardTypeLook(fixture.lookRow, fixture.defaults);
    assert.deepEqual(look, fixture.expectedLook);
    const identity = {
        ...fixture.identity,
        ...look,
    };
    const html = cardSigilsHtml(identity);
    assert.ok(!html.includes(fixture.markClass));
    assert.ok(!html.includes(fixture.iconClass));
    assert.ok(html.includes(fixture.identity.typeLabel));
});

test(fixture.defaultsTitle, () =>
{
    assert.deepEqual(CardTypeLook(fixture.plainRow, fixture.defaults), {});
    const html = cardSigilsHtml(fixture.identity);
    assert.ok(html.includes(fixture.markClass));
    const registry = registryOf(fixture.plainRow, fixture.chosenRow);
    const def = {
        ...fixture.card,
        cardType: fixture.chosenRow.id,
    };
    const chosen = SigilTypeOf(def, fixture.chosenRow.faceLabel, registry);
    assert.equal(chosen.toLowerCase(), fixture.chosenAction);
});

test(fixture.tint.title, () =>
{
    assert.equal(FaceTintAttribute(fixture.tint.token), fixture.tint.attribute);
    assert.equal(FaceTintStyle(fixture.tint.token), fixture.tint.style);
    assert.equal(FaceTintStyle(fixture.tint.camel), fixture.tint.camelStyle);
    assert.equal(FaceTintAttribute(''), '');
    assert.equal(FaceTintStyle(''), '');
});
