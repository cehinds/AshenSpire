import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { GetActiveScoring } from '../src/model/activeScoring.js';
import { ScoreCard } from '../src/model/combatPower.js';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';
import { SetActiveCustomTags } from '../src/model/customTags.js';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const registries = createRegistries(contentBundle);
const TAG_ID = 'custom:fixtureEmber';
const watch = fixture.cards.find(card => card.id === fixture.watchId);
const [tagTrigger] = watch.triggers;
const plain = structuredClone(watch);
delete plain.triggers;
const carrier = {
    ...plain,
    tags: [TAG_ID],
};

let tagConfig = { tags: [] };

function useTag(triggers)
{
    tagConfig = {
        tags: [
            {
                id: TAG_ID,
                members: [],
                triggers,
            },
        ],
    };
    SetActiveCustomTags(tagConfig);
}

function scoreOf(card)
{
    const scoring = GetActiveScoring();
    return ScoreCard(CardDefinitionToScoreFace(card, {
        scoring,
        registries: {
            ...registries,
            balance: {
                ...registries.balance,
                customTags: tagConfig,
            },
        },
    }), scoring).raw;
}

test('a carrier card text gains the tag trigger sentence from the words file', () =>
{
    useTag([tagTrigger]);
    assert.match(TextFromEffects(carrier), /Gain \{block\} Block\. When you play a card: Gain 3 Block\.$/);
    useTag([]);
    assert.equal(TextFromEffects(carrier), 'Gain {block} Block.');
});

test('a tag trigger counts toward each carrier through triggerScale', () =>
{
    useTag([]);
    const without = scoreOf(carrier);
    useTag([tagTrigger]);
    assert.ok(scoreOf(carrier) > without);
    assert.equal(scoreOf(plain), without, 'a card without the tag is unchanged');
    SetActiveCustomTags(null);
});

test('the tag tooltip says what the tag triggers do', async () =>
{
    const { DescribeFeature } = await import('../tools/score-studio/studio/featureText.js');
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    state.scoring ??= GetActiveScoring();
    useTag([tagTrigger]);
    const described = DescribeFeature('tag', TAG_ID);
    assert.match(described.does, /When you play a card: Gain 3 Block\./);
    SetActiveCustomTags(null);
});
