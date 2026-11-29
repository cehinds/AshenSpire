import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_TEMPLATES_KIND,
  CARD_TEMPLATES_PATH,
  TEMPLATE_CARD_FIELDS,
  TemplateCardFields,
  TemplateNameProblem,
  TemplateIdFor,
  SaveCardAsTemplate,
  TEMPLATE_NAME_LIMIT,
  RenameTemplate,
  DeleteTemplate,
  CardFromTemplate,
  FreshCardId,
  MissingArtLayerIds,
  GroupTemplatesByType,
  TemplateFile,
  ParseTemplateFile,
  MergeImportedTemplates,
} from '../tools/score-studio/cardTemplates.js';
import { InitCardTemplatesUi } from '../tools/score-studio/cardTemplatesUi.js';

const EXPECTED_TEMPLATES_PATH = 'content/source/studio/templates.json';
const NAME_MISSING_TEXT = 'Give the template a name.';
const SAVED_AT = '2026-11-26T00:00:00.000Z';
const FORMAT_VERSION = 1;
const STUDIO_FLAG_PREFIX = '_';
const EFFECT_PROBLEM = 'Effect 2 must be an object with an "op" name.';

function sourceCard()
{
  return {
    id: 'reaver.cleave',
    name: 'Cleave',
    class: 'reaver',
    rarity: 'uncommon',
    type: 'attack',
    icon: 'attack',
    cost: 2,
    staminaCost: 2,
    manaCost: 1,
    costRule: 'fixed',
    damageSchool: 'physical',
    magicShare: 0.25,
    effects: [
      {
        op: 'damage',
        amount: 8,
        target: 'allEnemies',
      },
      {
        op: 'applyStatus',
        status: 'weak',
        amount: 1,
        target: 'allEnemies',
      },
    ],
    tags: [
      'camp:physical',
      'classification.attack',
      'targeting:area',
      'targeting.allEnemies',
    ],
    keywords: ['exhaust'],
    kindIds: ['classification.attack'],
    textTemplate: 'Deal {damage} to all enemies.',
    upgradeMenu: { a: 1 },
    scoringOverride: { rank: 3 },
    _edited: true,
    _autoName: false,
    _custom: false,
    _newDraft: true,
  };
}

// The saved list from one Save as template of `card` under `name`.
function savedList(templates, card, options)
{
  return SaveCardAsTemplate(templates, card, options).templates;
}

// A templates file text like `good` with its list replaced.
function fileWith(good, templates)
{
  return JSON.stringify({
    ...good,
    templates,
  });
}

function brokenFileCases(good)
{
  const kit = good.templates[0];
  const renamedCopy = {
    ...kit,
    id: 'template.kit-2',
    name: 'KIT',
  };
  return [
    ['{ nope', /^Not valid JSON/],
    ['[]', /one JSON object/],
    [JSON.stringify({ ...good, kind: 'other' }), /Not a card templates file/],
    [JSON.stringify({ ...good, formatVersion: 2 }), /Format version 2 is not supported/],
    [JSON.stringify({ ...good, templates: {} }), /"templates" must be a list/],
    [fileWith(good, [{ ...kit, name: '' }]), /Template 1: Give the template a name/],
    [fileWith(good, [{ ...kit, id: 'bad id' }]), /Template 1 \("Kit"\): "id"/],
    [fileWith(good, [{ ...kit, card: [] }]), /"card" must be an object/],
    [fileWith(good, [{ ...kit, card: { effects: [] } }]), /needs a "type"/],
    [fileWith(good, [{ ...kit, artLayerIds: [1] }]), /"artLayerIds" must be a list of text/],
    [
      fileWith(good, [
        kit,
        kit,
      ]),
      /Template 2: the id "template.kit" is used twice/,
    ],
    [
      fileWith(good, [
        kit,
        renamedCopy,
      ]),
      /Template 2: the name "KIT" is used twice/,
    ],
  ];
}

test('the template file lives in the Studio save folder', () =>
{
  assert.equal(CARD_TEMPLATES_PATH, EXPECTED_TEMPLATES_PATH);
});

test('a template keeps mechanics only and drops the id, the name, `_` flags and '
  + 'scoringOverride', () =>
{
  const card = sourceCard();
  const fields = TemplateCardFields(card);
  assert.deepEqual(Object.keys(fields).sort(), [...TEMPLATE_CARD_FIELDS].sort());
  const droppedFields = [
    'id',
    'name',
    'class',
    'icon',
    'kindIds',
    'textTemplate',
    'upgradeMenu',
    'scoringOverride',
  ];
  for (const dropped of droppedFields)
  {
    assert.equal(dropped in fields, false, dropped);
  }
  assert.equal(Object.keys(fields).some(key => key.startsWith(STUDIO_FLAG_PREFIX)), false);
  assert.deepEqual(fields.effects, card.effects);
  assert.deepEqual(fields.tags, card.tags);
  assert.equal(fields.magicShare, 0.25);
  // A deep copy: no array is shared with the card.
  assert.notEqual(fields.effects, card.effects);
  assert.notEqual(fields.effects[0], card.effects[0]);
  assert.notEqual(fields.tags, card.tags);
});

test('Save as template stores a named template under its type and leaves the card untouched', () =>
{
  const card = sourceCard();
  const before = structuredClone(card);
  const saved = SaveCardAsTemplate([], card, {
    name: '  Area cleave ',
    artLayerIds: [
      'layer-1',
      'layer-1',
    ],
    now: SAVED_AT,
  });
  assert.deepEqual(card, before, 'the source card is byte-identical');
  assert.equal(saved.replaced, false);
  assert.deepEqual(saved.template, {
    id: 'template.area-cleave',
    name: 'Area cleave',
    cardType: 'attack',
    createdAt: SAVED_AT,
    card: TemplateCardFields(before),
    artLayerIds: ['layer-1'],
  });
  assert.equal(saved.templates.length, 1);
});

test('an empty or overlong name stores nothing and names the problem', () =>
{
  const list = [];
  const emptyName = SaveCardAsTemplate(list, sourceCard(), { name: '   ' });
  const longName = SaveCardAsTemplate(list, sourceCard(), { name: 'x'.repeat(61) });
  assert.equal(emptyName.problem, NAME_MISSING_TEXT);
  assert.match(longName.problem, /60 characters/);
  assert.equal(TemplateNameProblem('Fine'), '');
  assert.deepEqual(list, []);
});

test('a taken name asks first; Cancel stores nothing and Replace keeps the id with the new '
  + 'content', () =>
{
  const first = savedList([], sourceCard(), {
    name: 'Cleave kit',
    now: 'then',
  });
  const frozen = structuredClone(first);
  const other = {
    ...sourceCard(),
    type: 'skill',
    effects: [
      {
        op: 'block',
        amount: 5,
        target: 'self',
      },
    ],
  };
  const asked = SaveCardAsTemplate(first, other, { name: 'cleave KIT' });
  assert.equal(asked.taken.id, 'template.cleave-kit',
    'a taken name (any case) returns the existing template');
  assert.equal(asked.templates, undefined, 'nothing is stored until Replace');
  assert.deepEqual(first, frozen);
  const replaced = SaveCardAsTemplate(first, other, {
    name: 'cleave KIT',
    replace: true,
    now: 'now',
  });
  assert.equal(replaced.replaced, true);
  assert.equal(replaced.templates.length, 1);
  assert.equal(replaced.template.id, 'template.cleave-kit', 'Replace keeps the id');
  assert.equal(replaced.template.cardType, 'skill');
  assert.deepEqual(replaced.template.card.effects, other.effects);
  assert.deepEqual(first, frozen, 'the old list is not changed');
});

test('template ids are template.<slug> and stay unique', () =>
{
  const takenIds = [
    { id: 'template.heavy-blow' },
    { id: 'template.heavy-blow-2' },
  ];
  assert.equal(TemplateIdFor('Heavy Blow!!'), 'template.heavy-blow');
  assert.equal(TemplateIdFor('Heavy blow', takenIds), 'template.heavy-blow-3');
  assert.equal(TemplateIdFor('***'), 'template.template');
  const one = savedList([], sourceCard(), { name: 'Heavy blow' });
  const two = savedList(one, sourceCard(), { name: 'Heavy-blow' });
  assert.deepEqual(two.map(template => template.id), [
    'template.heavy-blow',
    'template.heavy-blow-2',
  ]);
});

test('a card from a template gets a fresh id, Auto-name on, New card defaults and equal '
  + 'mechanics', () =>
{
  const template = SaveCardAsTemplate([], sourceCard(), { name: 'Area cleave' }).template;
  const cards = [
    { id: 'custom.card_1' },
    { id: 'custom.card_1_new' },
  ];
  const id = FreshCardId(cards, 1);
  assert.equal(id, 'custom.card_1_new_new', "New's id loop checks every card");
  let normalized = 0;
  const card = CardFromTemplate(template, {
    id,
    normalize: definition =>
    {
      normalized++;
      return definition;
    },
    textFor: definition => `text for ${definition.type}`,
  });
  assert.equal(normalized, 1);
  assert.equal(card.id, id);
  assert.equal(card._autoName, true, 'the name is generated');
  assert.equal(card._custom, true);
  assert.equal(card._edited, true);
  assert.equal(card.class, 'colorless', 'dropped fields take New card defaults');
  assert.equal(card.textTemplate, 'text for attack');
  assert.notEqual(card.name, 'Area cleave', "the template's name is not copied");
  assert.deepEqual(TemplateCardFields(card), template.card, 'mechanics equal the template');
  assert.equal('scoringOverride' in card, false);
});

test('copy, not linked: editing or replacing a template never changes a card made from it', () =>
{
  const list = savedList([], sourceCard(), { name: 'Kit' });
  const card = CardFromTemplate(list[0], { id: 'custom.card_a' });
  const cardBefore = JSON.stringify(card);
  list[0].card.effects[0].amount = 99;
  list[0].card.tags.push('extra');
  assert.equal(JSON.stringify(card), cardBefore);
  const renamed = RenameTemplate(list, list[0].id, 'Kit renamed').templates;
  const replaced = savedList(renamed, {
    type: 'power',
    effects: [],
  }, {
    name: 'Kit renamed',
    replace: true,
  });
  DeleteTemplate(replaced, replaced[0].id);
  assert.equal(JSON.stringify(card), cardBefore);
  // And the other way: editing the card does not change the template.
  const fresh = savedList([], sourceCard(), { name: 'Kit' });
  const made = CardFromTemplate(fresh[0], { id: 'custom.card_b' });
  made.effects[0].amount = 1;
  made.tags.length = 0;
  assert.equal(fresh[0].card.effects[0].amount, 8);
  assert.ok(fresh[0].card.tags.length > 0);
});

test('rename keeps the id and content and refuses an empty or taken name; delete removes one', () =>
{
  let list = savedList([], sourceCard(), { name: 'One' });
  list = savedList(list, sourceCard(), { name: 'Two' });
  const renamed = RenameTemplate(list, 'template.one', 'Uno');
  assert.equal(renamed.templates[0].id, 'template.one');
  assert.equal(renamed.templates[0].name, 'Uno');
  assert.deepEqual(renamed.templates[0].card, list[0].card);
  assert.equal(RenameTemplate(list, 'template.one', ' ').problem, NAME_MISSING_TEXT);
  assert.match(RenameTemplate(list, 'template.one', 'two').problem, /already named "Two"/);
  assert.ok(RenameTemplate(list, 'template.one', 'ONE').templates,
    'a case change of its own name is allowed');
  const remainingIds = DeleteTemplate(list, 'template.one').map(template => template.id);
  assert.deepEqual(remainingIds, ['template.two']);
  assert.equal(list.length, 2, 'the input list is not changed');
});

test('templates group by card type, attacks first, names sorted', () =>
{
  let list = [];
  const namedTypes = [
    ['Zed', 'skill'],
    ['Alpha', 'power'],
    ['Bash', 'attack'],
    ['Axe', 'attack'],
  ];
  for (const [name, type] of namedTypes)
  {
    list = savedList(list, {
      type,
      effects: [],
    }, { name });
  }
  const grouped = GroupTemplatesByType(list).map(group =>
  {
    return [
      group.type,
      group.templates.map(template => template.name),
    ];
  });
  assert.deepEqual(grouped, [
    ['attack', ['Axe', 'Bash']],
    ['skill', ['Zed']],
    ['power', ['Alpha']],
  ]);
});

test('missing art layers are reported, layers are never copied', () =>
{
  const template = SaveCardAsTemplate([], sourceCard(), {
    name: 'Kit',
    artLayerIds: [
      'layer-1',
      'layer-gone',
    ],
  }).template;
  assert.deepEqual(MissingArtLayerIds(template, [{ id: 'layer-1' }]), ['layer-gone']);
  assert.equal('artLayers' in CardFromTemplate(template, { id: 'custom.card_x' }), false);
});

test('export then import round-trips the templates', () =>
{
  let list = savedList([], sourceCard(), {
    name: 'One',
    artLayerIds: ['layer-1'],
    now: 't1',
  });
  list = savedList(list, {
    type: 'skill',
    effects: [
      {
        op: 'block',
        amount: 4,
      },
    ],
  }, {
    name: 'Two',
    now: 't2',
  });
  const file = TemplateFile(list);
  assert.equal(file.kind, CARD_TEMPLATES_KIND);
  assert.equal(file.formatVersion, FORMAT_VERSION);
  const parsed = ParseTemplateFile(JSON.stringify(file, null, 2));
  assert.deepEqual(parsed.templates, list);
  const merged = MergeImportedTemplates([], parsed.templates);
  const namesAndIds = merged.templates.map(template => [template.name, template.id]);
  assert.deepEqual(namesAndIds, [
    ['One', 'template.one'],
    ['Two', 'template.two'],
  ]);
  const mergedCards = merged.templates.map(template => template.card);
  assert.deepEqual(mergedCards, list.map(template => template.card));
});

test('importing clashing names numbers them and every imported template gets a fresh id', () =>
{
  const existing = savedList([], sourceCard(), { name: 'Kit' });
  const incoming = [
    { ...existing[0] },
    {
      ...existing[0],
      id: 'template.other',
      name: 'kit',
    },
  ];
  const merged = MergeImportedTemplates(existing, incoming);
  assert.deepEqual(merged.templates.map(template => template.name), [
    'Kit',
    'Kit 2',
    'kit 3',
  ]);
  const ids = merged.templates.map(template => template.id);
  assert.equal(new Set(ids).size, ids.length, 'ids stay unique');
  assert.equal(merged.added.length, 2);
  assert.equal(existing.length, 1, 'the existing list is not changed');
});

test('a broken file changes nothing and names its first problem', () =>
{
  const good = TemplateFile(savedList([], sourceCard(), { name: 'Kit' }));
  for (const [text, pattern] of brokenFileCases(good))
  {
    const result = ParseTemplateFile(text);
    assert.equal(result.templates, undefined, text);
    assert.match(result.problem, pattern, text);
  }
  const refused = ParseTemplateFile(good, {
    checkCard: card =>
    {
      return card.effects.length > 1
        ? EFFECT_PROBLEM
        : '';
    },
  });
  assert.equal(refused.problem, `Template 1 ("Kit"): ${EFFECT_PROBLEM}`,
    "the Studio's card checks are reused");
});

test('import keeps only template card fields', () =>
{
  const file = {
    kind: CARD_TEMPLATES_KIND,
    formatVersion: FORMAT_VERSION,
    templates: [
      {
        id: 'template.kit',
        name: 'Kit',
        card: {
          type: 'attack',
          id: 'leak',
          name: 'Leak',
          _autoName: false,
          scoringOverride: {},
          effects: [],
        },
      },
    ],
  };
  const { templates } = ParseTemplateFile(file);
  assert.deepEqual(templates[0].card, {
    type: 'attack',
    effects: [],
  });
  assert.deepEqual(templates[0].artLayerIds, []);
});

test('a stored file that fails the checks is held whole: none load, Save writes it back', () =>
{
  const toasts = [];
  const state = {
    templates: [],
    savedTemplates: [],
    cards: [],
  };
  const ui = InitCardTemplatesUi({
    state,
    checkCard: () => '',
    toast: message => toasts.push(message),
    pushHistory: () => undefined,
    saveDraft: () => undefined,
  });
  const keptTemplate = {
    id: 'template.kit',
    name: 'Kit',
    cardType: 'attack',
    createdAt: '',
    card: {
      type: 'attack',
      effects: [],
    },
    artLayerIds: [],
  };
  const stored = [
    {
      id: 'template.broken',
    },
    keptTemplate,
  ];
  assert.match(ui.saveFile.apply({ templates: stored }), /name/);
  assert.deepEqual(state.templates, []);
  assert.deepEqual(ui.saveFile.read().templates, stored);
  assert.equal(toasts.length, 1);
  ui.openSaveAsTemplate('any.card');
  assert.equal(toasts.length, 2, 'Save as template is refused while the file is held');
  assert.equal(ui.restoreDraft([keptTemplate]), false);
  assert.deepEqual(ui.saveFile.read().templates, stored);
});

test('a numbered import name stays within the name limit', () =>
{
  const longName = 'L'.repeat(TEMPLATE_NAME_LIMIT);
  const existing = SaveCardAsTemplate([], sourceCard(), { name: longName }).templates;
  const { added } = MergeImportedTemplates(existing, existing);
  assert.equal(added[0].name.length, TEMPLATE_NAME_LIMIT);
  assert.match(added[0].name, / 2$/);
});
