// Owner rule: the Card text Studio shows is what the card face prints, filled numbers and all.
// Studio reads the face's own markup (faceRulesText.js), so every core card agrees with the face.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderCard } from '../src/ui/components/card.js';
import { withKitDom } from './helpers/dom.mjs';
import {
    MemoryStorage,
    WithRecordedMarkup,
} from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
// Loading the scoring controls first settles Studio's import cycle, as the page does.
await import('../tools/score-studio/studio/scoringControls.js');
const { FaceTextFor } = await import('../tools/score-studio/studio/cardFaceBuild.js');
const { FaceRulesText } = await import('../tools/score-studio/studio/faceRulesText.js');
const { studioRegistries } = await import('../tools/score-studio/studio/studioCore.js');
const { CardOwnRulesFor } = await import('../tools/score-studio/studio/cardText.js');

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-face-text.json', import.meta.url));
const ROOT_PATH = fileURLToPath(new URL('../', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));
const packCards = JSON.parse(readFileSync(ROOT_PATH + Case.cardsFile, TEXT_ENCODING));
const isSweep = card => card.effects?.some(effect =>
    effect.op === Case.damageOp && effect.target === Case.areaTarget);
const TOKEN = new RegExp(Case.tokenPattern);

function withFaces(run)
{
    return withKitDom(dom => WithRecordedMarkup(dom, run));
}

test('Studio shows the sweep face text with its numbers filled', () => withFaces(() =>
{
    const card = packCards.find(isSweep);
    const shown = FaceTextFor(card);
    assert.ok(shown.length > 0, 'the face prints text');
    assert.ok(!TOKEN.test(shown), `no {token} left in "${shown}"`);
    assert.ok(shown.includes(Case.sweepFaceWording), `the face wording: "${shown}"`);
    assert.ok(!shown.includes(Case.templateWording), `not the template wording: "${shown}"`);
}));

test('every core card: Studio card text equals the words its face prints', () => withFaces(() =>
{
    for (const card of packCards)
    {
        const face = renderCard(
            studioRegistries,
            { cardId: card.id },
            {
                inspection: false,
                level: 'inspect',
                definition: studioRegistries.cards.get(card.id),
                rules: CardOwnRulesFor(card),
                showArt: true,
            },
        );
        const printed = face
            ? FaceRulesText(face.innerHTML)
            : '';
        assert.ok(printed.length > 0, `${card.id} prints text`);
        assert.equal(FaceTextFor(card), printed, card.id);
    }
}));
