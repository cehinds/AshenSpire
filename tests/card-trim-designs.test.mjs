import assert from 'node:assert/strict';
import test from 'node:test';
import { balance } from '../src/content/balance.js';
import { contentBundle } from '../src/content/index.js';
import { applyGameProfileToContent, resolveGameProfile } from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { PackCardDataProblem } from '../tools/score-studio-pack-cards.mjs';
import { renderCard } from '../src/ui/components/card.js';
import { CardTrimCatalog, CardTrimFor } from '../src/ui/components/cardTrim.js';
import { withModalDom } from './helpers/dom.mjs';

const catalog = createRegistries(applyGameProfileToContent(contentBundle, resolveGameProfile('default')));
const reference = { cardId: catalog.cards.all().find((card) => card.id.startsWith('core.')).id };
const definition = catalog.cards.get(reference.cardId);

test('every listed trim paints its own perimeter and keeps the card face and ribbon', () =>
{
    withModalDom(() =>
    {
        const motifs = new Set();
        for (const [id, design] of Object.entries(CardTrimCatalog(catalog)))
        {
            const card = { ...definition, art: { ...definition.art, trim: id } };
            const face = renderCard(catalog, reference, { definition: card, level: 'inspect' });
            const themed = face.querySelector('[data-card-trim]');
            assert.equal(themed.dataset.cardTrim, id);
            assert.ok(themed.querySelector('[data-component="card-trim"]'));
            assert.ok(themed.querySelector('[data-component="flag"]'));
            assert.ok(themed.querySelector('[data-card-binding="rules"]'));
            const engraving = themed.querySelector('[data-trim-motif]');
            assert.equal(engraving.dataset.trimMotif, design.motif);
            assert.equal(Number(engraving.dataset.cardLayer), balance.illustratedCard.layers.trim);
            assert.ok(design.tags.length);
            motifs.add(design.motif);
        }
        assert.ok(motifs.size >= 5);
        const ordinary = renderCard(catalog, reference, { definition, level: 'inspect' });
        assert.equal(ordinary.querySelector('[data-trim-motif]'), null);
    });
});

test('active trim config and older cards use a valid frame and sparse pack edits accept trim', () =>
{
    const [id, design] = Object.entries(CardTrimCatalog())[0];
    const card = { ...definition, art: { trim: id } };
    const empty = { balance: { illustratedCard: { trims: {} } } };
    assert.equal(CardTrimFor(card, empty), null);
    assert.equal(CardTrimFor({ art: { trim: 'unknown' } }, catalog), null);
    assert.equal(CardTrimFor(card, { balance: {} }).motif, design.motif);
    const payload = {
        cards: [{ id: reference.cardId, set: { art: card.art }, unset: [] }],
        removedCardIds: [],
    };
    assert.equal(PackCardDataProblem(payload), null);
});
