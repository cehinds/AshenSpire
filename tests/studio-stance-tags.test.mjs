// Stances are tags in the card editor, read from the approved stance list the game plays.
// Cases come from tests/fixtures/studio-stance-tags.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-stance-tags.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const cardKinds = fixture.cardKindsText.split(' ');

// Studio state reads browser storage at import; an in-memory store stands in for it.
const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { search: '' };
const { TagOptions } = await import('../tools/score-studio/studio/addFeatureList.js');
const {
  ApprovedStanceList,
  AvailableCardKinds,
  CardKindLabel,
  CardStanceChoices,
  CardStanceTagMap,
  StanceTagEntries,
} = await import('../tools/score-studio/studio/stanceTags.js');
const {
  ApplyStudioStanceOverrides,
  studioRegistries,
} = await import('../tools/score-studio/studio/studioCore.js');
const { TagChoices } = await import(
  '../tools/score-studio/studio/workspace/inspector/triggerTagChoices.js',
);
await import('../tools/score-studio/studio/cardEdit.js');
const { PopulateRebalanceStanceOptions } = await import(
  '../tools/score-studio/studio/rebalancePreview.js',
);
const { RegisterStudioRecordSources } = await import(
  '../tools/score-studio/studio/studioRecordSources.js',
);
const { SourceItems, SourceOptions } = await import(
  '../tools/score-studio/contentEditor/formKit/optionSource.js',
);
const { PercentGroups } = await import('../tools/score-studio/cardPoolForm.js');
const { GenerateCardBatch } = await import('../src/model/cardGenerator.js');
const { RebalanceCard } = await import('../tools/score-studio/focusedRebalance.js');
const { SetStancesEnabled } = await import('../src/model/stanceList.js');
const { withKitDom } = await import('./helpers/dom.mjs');

const FIELDS_JSON = JSON.parse(readFileSync(
  fileURLToPath(new URL('../games/ashenspire/modules/stances/fields.json', import.meta.url)),
  'utf8',
));
const CARD_TYPES_SECTION = JSON.parse(readFileSync(
  fileURLToPath(new URL('../tools/score-studio/contentEditor/sections/cardTypes.json', import.meta.url)),
  'utf8',
));
const IDENTITY_CONFLICTS_SECTION = JSON.parse(readFileSync(
  fileURLToPath(new URL('../tools/score-studio/contentEditor/sections/identityConflicts.json', import.meta.url)),
  'utf8',
));
const STANCES_DEFAULTS = JSON.parse(readFileSync(
  fileURLToPath(new URL('../games/ashenspire/modules/stances/defaults.json', import.meta.url)),
  'utf8',
));

function offeredLabels()
{
  return new Map(TagOptions().map(([value, label]) => [
    value.slice(fixture.tagValuePrefix.length),
    label,
  ]));
}

test('the game plays an approved stance list the card editor reads', () =>
{
  assert.ok(ApprovedStanceList().length > 0);
});

test('every stance tag is offered with the stance list words', () =>
{
  const offered = offeredLabels();
  for (const [tag, label] of Object.entries(fixture.labelledTags))
  {
    assert.equal(offered.get(tag), label, tag);
  }
});

test('with every stance on, every Card Type stays', () =>
{
  assert.deepEqual(AvailableCardKinds(cardKinds), cardKinds);
});

test('turning a stance off hides its Card Type and its tag', () =>
{
  const off = SetStancesEnabled(ApprovedStanceList(), fixture.turnedOff.ids, false);
  const kinds = AvailableCardKinds(cardKinds, off);
  for (const kind of fixture.turnedOff.hiddenKinds)
  {
    assert.ok(!kinds.includes(kind), kind);
  }
  const disabledTags = StanceTagEntries(off).filter(row => !row.enabled).map(row => row.tag);
  assert.deepEqual(disabledTags.sort(), [...fixture.turnedOff.hiddenTags].sort());
});

test('live stance overrides update gameProfile, choices, tags, card types, generator, rebalance, and option sources', () =>
{
  const customList = [
    {
      id: 'attack',
      kind: 'stance',
      enabled: true,
      name: 'Strike',
      icon: 'attack',
      neutral: false,
      beats: ['parry'],
      relatedTags: ['maneuver:attack'],
    },
    {
      id: 'parry',
      kind: 'stance',
      enabled: true,
      name: 'Parry',
      icon: 'defense',
      neutral: false,
      beats: ['attack'],
      relatedTags: ['maneuver:parry'],
    },
    {
      id: 'skill',
      kind: 'stance',
      enabled: true,
      name: 'Utility',
      icon: 'skill',
      neutral: true,
      beats: [],
      relatedTags: [],
    },
    {
      id: 'counter',
      kind: 'tag',
      enabled: false,
      name: 'Counter',
      maneuver: 'counter',
      relatedTags: ['maneuver:counter'],
    },
  ];
  try
  {
    ApplyStudioStanceOverrides(customList, {
      ruleset: 'triangle',
      triangle: { winnerMultiplier: 1.5 },
    });

    // Runtime gameProfile reflects live edited stance rules and derived keys.
    const liveStances = studioRegistries.gameProfile.modules.stances;
    assert.equal(liveStances.triangle.winnerMultiplier, 1.5);
    assert.deepEqual(liveStances.triangle.include, ['attack', 'parry', 'skill']);
    assert.equal(liveStances.triangle.labels.attack, 'Strike');
    assert.equal(liveStances.triangle.labels.parry, 'Parry');

    // Choices for Batch Generate / Rebalance match enabled entries in list order.
    const choices = CardStanceChoices();
    assert.deepEqual(
      choices.map(choice => [choice.value, choice.label]),
      [
        ['attack', 'Strike'],
        ['parry', 'Parry'],
        ['skill', 'Utility'],
      ],
    );
    const tagMap = CardStanceTagMap();
    assert.equal(tagMap.parry, 'maneuver:parry');
    assert.equal(tagMap.skill, null);

    // Renamed stance updates Card Type label.
    assert.equal(CardKindLabel({ id: 'attack', name: 'Attack', stance: 'attack' }), 'Strike');

    // Add Feature and Trigger Tag choices add custom stance tags and hide disabled & deleted ones.
    const offered = offeredLabels();
    assert.ok(offered.has('maneuver:parry'));
    assert.equal(offered.has('maneuver:counter'), false);
    assert.equal(offered.has('maneuver:smash'), false);
    assert.ok(offered.has('maneuver:casting'));

    const triggerTags = new Set(TagChoices().map(choice => choice.value));
    assert.ok(triggerTags.has('maneuver:parry'));
    assert.equal(triggerTags.has('maneuver:counter'), false);
    assert.equal(triggerTags.has('maneuver:smash'), false);

    // Batch card generation and focused rebalance accept live custom stances and neutral stances.
    const allowedStances = choices.map(choice => choice.value);
    const { cards } = GenerateCardBatch(
      {
        count: 1,
        seed: 'custom-stance-seed',
        cls: 'reaver',
        camp: 'physical',
        type: 'attack',
        rank: 2,
        stances: ['parry'],
      },
      { allowedStances, stanceTags: tagMap },
    );
    assert.equal(cards.length, 1);
    assert.ok(cards[0].tags.includes('maneuver:parry'));

    const neutralBatch = GenerateCardBatch(
      {
        count: 1,
        seed: 'neutral-stance-seed',
        cls: 'reaver',
        camp: 'physical',
        type: 'skill',
        rank: 1,
        stances: ['skill'],
      },
      { allowedStances, stanceTags: tagMap },
    );
    assert.equal(neutralBatch.cards[0].tags.some(tag => tag.startsWith('maneuver:')), false);

    const syntheticCard = {
      id: 'test.customStanceCard',
      name: 'Test Slash',
      class: 'reaver',
      rarity: 'common',
      cost: 1,
      staminaCost: 1,
      manaCost: 0,
      costRule: 'fixed',
      type: 'attack',
      icon: 'attack',
      keywords: [],
      effects: [{ op: 'damage', target: 'enemy', amount: 8 }],
      tags: ['camp:physical', 'maneuver:attack', 'classification.attack'],
      textTemplate: 'Deal {damage} damage.',
      damageSchool: 'physical',
    };
    const rebalanced = RebalanceCard(
      syntheticCard,
      { targetRank: 2, preferredStances: ['parry'], seed: 5 },
      { allowedStances, stanceTags: tagMap },
    );
    assert.equal(rebalanced.feasible, true, rebalanced.constraintErrors.join('; '));
    assert.ok(rebalanced.card.tags.includes('maneuver:parry'));
    assert.equal(rebalanced.card.tags.includes('maneuver:attack'), false);

    // Rebalance modal checkboxes rebuild dynamically and preserve still-valid checked choices.
    withKitDom(() =>
    {
      const host = document.createElement('div');
      host.id = 'rebal-stance-options';
      document.body.append(host);
      PopulateRebalanceStanceOptions(choices);
      const inputs = [...host.querySelectorAll('input')];
      assert.deepEqual(inputs.map(input => input.value), ['attack', 'parry', 'skill']);
      assert.ok(inputs.every(input => input.type === 'checkbox'));
      inputs[1].checked = true;
      PopulateRebalanceStanceOptions(choices.slice(1));
      const updated = [...host.querySelectorAll('input')];
      assert.deepEqual(updated.map(input => [input.value, input.checked]), [
        ['parry', true],
        ['skill', false],
      ]);
    });

    // Game rules option sources use live stances without leaking deleted defaults.
    RegisterStudioRecordSources();
    const fakeStore = {
      Root: (file) => (file === 'games/ashenspire/modules/stances/defaults.json' ? STANCES_DEFAULTS : {}),
    };
    const activeFromEntry = SourceOptions(FIELDS_JSON.optionSources.activeStances, {
      sections: [],
      store: fakeStore,
      entryValue: { triangle: { include: ['attack', 'parry'] } },
    });
    assert.deepEqual(activeFromEntry, ['attack', 'parry']);

    const cardTypeStanceField = CARD_TYPES_SECTION.fields.find(field => field.path === 'stance');
    const cardTypeStances = SourceItems(cardTypeStanceField.from, {
      sections: [],
      store: fakeStore,
    });
    assert.deepEqual(
      cardTypeStances.map(entry => [entry.value, entry.item?.name]),
      [
        ['attack', 'Strike'],
        ['parry', 'Parry'],
        ['skill', 'Utility'],
        ['counter', 'Counter'],
      ],
    );

    const maneuverOrderField = IDENTITY_CONFLICTS_SECTION.fields.find(
      field => field.path === 'precedence.maneuver',
    );
    const maneuverOptions = SourceOptions(maneuverOrderField.from, {
      sections: [],
      store: fakeStore,
    });
    assert.ok(maneuverOptions.includes('parry'));
    assert.ok(maneuverOptions.includes('ranged'));
    assert.ok(maneuverOptions.includes('casting'));
    assert.equal(maneuverOptions.includes('smash'), false);

    // Card pool form respects enabled types and live stance labels.
    const groups = PercentGroups(5, [
      { id: 'attack', label: 'Strike' },
      { id: 'skill', label: 'Skill' },
    ]);
    const typeGroup = groups.find(group => group.key === 'type');
    assert.deepEqual(typeGroup.keys, ['attack', 'skill']);
    assert.equal(typeGroup.name('attack'), 'Strike');
  }
  finally
  {
    ApplyStudioStanceOverrides(null, null);
  }
});
