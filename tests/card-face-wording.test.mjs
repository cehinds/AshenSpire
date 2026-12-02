import test from 'node:test';
import assert from 'node:assert/strict';
import { MissingFaceWording } from '../src/model/cardFaceWording.js';

test('custom wording requires live tokens and explicit downsides', () =>
{
    const card = {
        textTemplate: 'Gain {block} Block. Gain {ward} Ward. Lose {hp} HP.',
        keywords: ['exhaust'],
        faceWording: { mode: 'custom', text: 'Gain {block} Block.' },
    };
    assert.deepEqual(MissingFaceWording(card), ['{ward}', '{hp}', 'cost', 'exhaust']);
    card.faceWording.text = 'Gain {block} Block. Gain {ward} Ward. Lose {hp} HP. Exhaust.';
    assert.deepEqual(MissingFaceWording(card), []);
    delete card.faceWording;
    assert.deepEqual(MissingFaceWording(card), []);
});
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { renderCard } from '../src/ui/components/card.js';
import { withKitDom } from './helpers/dom.mjs';

test('explicit wording renders live values as escaped authored text', () =>
{
    const registries = createRegistries(contentBundle);
    const base = registries.cards.all().find(card => card.effects?.some(effect => effect.op === 'block'));
    assert.ok(base);
    const definition = {
        ...base,
        textTemplate: 'Gain {block} Block. <script>unsafe</script>',
        faceWording: { mode: 'authored' },
    };
    withKitDom(dom =>
    {
        const proto = Object.getPrototypeOf(dom.document.body);
        const descriptor = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
        const markup = new WeakMap();
        Object.defineProperty(proto, 'innerHTML', { configurable: true, set(value)
        {
            markup.set(this, value);
            descriptor.set.call(this, value);
        } });
        try
        {
            const card = renderCard(registries, { cardId: base.id }, { definition, inspection: false });
            const html = markup.get(card);
            assert.match(html, /Gain <span class="val[^\"]*">\d+<\/span> Block\./);
            assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/);
            assert.doesNotMatch(html, /<script>unsafe<\/script>/);
        }
        finally
        {
            Object.defineProperty(proto, 'innerHTML', descriptor);
        }
    });
});
import { StudioCardChanges } from '../tools/score-studio/packCardChanges.js';
import { MergePackCards } from '../tools/score-studio-pack-cards.mjs';
import { SCHEMAS } from '../src/model/schemas.js';

test('wording schema and Studio save preserve independent fields', () =>
{
    assert.ok(SCHEMAS.card.fields.faceWording);
    const before = { id: 'probe', textTemplate: 'Gain {block} Block.', extra: { keep: true } };
    const edited = { ...structuredClone(before), _edited: true,
        faceWording: { mode: 'custom', text: 'Gain {block} Block.', extra: 'keep' } };
    const cards = StudioCardChanges([edited], () => before);
    const saved = MergePackCards([before], { cards, removedCardIds: [] });
    assert.deepEqual(saved[0].extra, { keep: true });
    assert.deepEqual(saved[0].faceWording, edited.faceWording);
});
