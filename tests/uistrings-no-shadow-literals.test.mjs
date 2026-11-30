// tests/uistrings-no-shadow-literals.test.mjs — a migrated sentence has ONE home.
//
// #1489 moved about 200 rows of interface copy into content/source/uiStrings.csv.
// Six Codex findings on it were the same defect: the control's first face read
// t(id), and some other path (a refresh, a repaint, an aria-label, a tooltip
// title, a model's default label) still wrote the old literal, so rewording the
// row moved the text until the first repaint and then put it back. Fixing them
// one thread at a time did not stop the seventh. This sweep does.
//
// For every frozen migration fixture (including #1489, #1535, #1578, #1651 and #1671), plus
// any row the branch adds over origin/dev when git can say so, it takes the
// short, full and tip text and looks for that same text as a string, template
// or markup literal anywhere in src/ui. A hit is a control that can paint the
// old words. It is either routed through t()/UiFullText()/UiTooltipTitle(), or it is listed in
// ALLOWED below with the reason it is not copy (an id, a stored value, a lookup
// key) or not this row's copy (the same English word naming something else).
// An allowance that no longer matches anything fails too, so the list cannot rot.
//
// The matcher is deliberately literal-bounded: the text must open a literal
// (after ', ", ` or >) and end it, or be followed by a ${…} or a ' + concat. So
// 'Use name' does not count as the row "Use", and comments are stripped first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { uiStrings } from '../src/content/generated/uiStrings.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const csvIds = (text) => new Set(text.split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split(',')[0]).filter((id) => id && id !== 'id'));

const frozenMigrationIds = (number) => JSON.parse(readFileSync(join(ROOT, `tests/fixtures/uistrings-migrated-${number}.json`), 'utf8')).ids;
const PERMANENT_MIGRATIONS = [
  1489,
  1535,
  1578,
  1651,
  1671,
  1767,
  1850,
  1915,
  2190,
  2284,
  'common-controls',
  'core-profile',
  'effects-toggle',
  'blur-shadows',
  'card-art-builder-lifecycle',
  'modal-return',
  'wording',
  'smash-stance-rule',
  'settings-regroup',
  'owner-defaults-review',
  'ui-components-style',
];
const permanentMigratedIds = () => new Set(PERMANENT_MIGRATIONS.flatMap(frozenMigrationIds));

function migratedIds() {
  // Merged rows must remain protected when origin/dev advances or is absent.
  const ids = permanentMigratedIds();
  // Rows a branch adds after #1489 are swept too while they are under review.
  // A checkout without origin/dev (a tarball, a shallow clone) keeps the frozen list.
  try {
    const dev = csvIds(execFileSync('git', ['show', 'origin/dev:content/source/uiStrings.csv'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    for (const id of csvIds(readFileSync(join(ROOT, 'content/source/uiStrings.csv'), 'utf8'))) if (!dev.has(id)) ids.add(id);
  } catch { /* no origin/dev here */ }
  return ids;
}

// [file, text, reason]. Every entry must still match at least one site.
const ID = 'an id or stored value, not copy';
const ALLOWED = [
  ['src/ui/screens/combat.js', 'Select', 'an aria-label that starts with the verb (`Select ${name}`), not the reward.picks.prompt rows ("Select {count} card rewards")'],
  ['src/ui/components/creationCards.js', 'Stamina', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/components/creationCards.js', 'Mana', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/components/footerArt.js', 'Stamina', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/components/holdconfirm.js', 'Confirm', 'a sentence that merely starts with the word ("Confirm change"), not the common.confirm row'],
  ['src/ui/fx.js', 'Stamina', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/fx.js', 'Mana', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/input.js', 'Confirm', 'the keybinding table names its own control ("Confirm / Play", short "Confirm"); not the common.confirm button'],
  ['src/ui/input.js', 'Menu', 'the keybinding table names its own control ("Open Menu", short "Menu"); not the common.menu button'],
  ['src/ui/models/CombatantInspectorSections.js', 'Stamina', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/models/CombatantInspectorSections.js', 'Mana', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/models/ConfirmationReviewModel.js', 'Confirm', 'a list of banned generic words a review head must not use; not shown copy'],
  ['src/ui/models/WireframeChoiceModel.js', 'Short', 'a wireframe length option (short or long), not the smith.mount.short rows ("Short {n} Smithing Stone.")'],
  ['src/ui/models/ProgressionInspectionModel.js', 'Stamina', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/models/ProgressionInspectionModel.js', 'Mana', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/screens/combat.js', 'Confirm', 'a sentence that merely starts with the word ("Confirm <thing>"), not the common.confirm row'],
  ['src/ui/screens/customize.js', 'Mana', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/screens/customize.js', 'Stamina', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/screens/rest.js', 'Mana', 'a resource noun in a stat table or cost label; no canonical row owns the word, and no row text is repainted here'],
  ['src/ui/cardArtStyle.js', 'Reviewed', 'persisted CARD_ART_REVIEWED style identifier; the authoring tab and review checkbox read their own uiStrings rows'],
  ['src/ui/components/combatActionRow.js', 'Draw', 'opens the Draw pile; not the procedural builder draw-effect art cue'],
  ['src/ui/components/creationCards.js', 'Draw', 'character resource stat label for cards drawn per turn; not the builder draw-effect art cue'],
  ['src/ui/models/ProgressionInspectionModel.js', 'Draw', 'progression resource stat label for cards drawn per turn; not the builder draw-effect art cue'],
  ['src/ui/models/SmithSelectionModel.js', 'Draw', 'card upgrade draw-amount stat label; not the builder draw-effect art cue'],
  ['src/ui/components/smithUpgradeModal.js', 'None', 'the Smith requirement row when an item has no stat requirement; not the builder optional art-cue choice'],
  ['src/ui/components/combatantInspector.js', 'None', 'absence of a combatant current action; not the builder optional art-cue choice'],
  ['src/ui/screens/customize.js', 'None', 'absence of a starting relic or slot selection; not the builder optional art-cue choice'],
  [
    'src/ui/screens/settings.js',
    'Showing',
    'the display-scale readout ("Showing 1.20×"), not the art tier status line',
  ],
  ['src/ui/screens/rest.js', 'Heal', 'rest-site HP restoration sentence with its live amount; not the builder healing art cue'],
  // The status decay row starts with The {value}; these bounded matches share
  // only its article, not its lifecycle sentence or meaning.
  ['src/ui/components/overlay.js', 'The', 'declared-tab diagnostic sentence; not a status value decay sentence'],
  ['src/ui/models/PossessionVariantModel.js', 'The', 'missing resource-tier authoring diagnostic; not a status value decay sentence'],
  ['src/ui/screens/equipment.js', 'The', 'declared-view layout diagnostic sentence; not a status value decay sentence'],
  ['src/ui/screens/rest.js', 'The', 'relic-denied rest sentence; not a status value decay sentence'],
  ['src/ui/screens/settings.js', 'The', 'settings section tooltip fallback sentence; not a status value decay sentence'],
  ['src/ui/screens/equipment.js', 'Effects', 'the equipment detail fact name for authored item modifiers, a different meaning from the Effects settings switch'],
  ['src/ui/models/AdvancedSettingsGroups.js', 'Export', 'stable advanced-section key compared for topic routing; its displayed heading reads settings.group.Export'],
  ['src/ui/screens/settings.js', 'Export', 'persisted advancedGroup and section id for diagnostics; the displayed heading reads settings.group.Export'],
  ['src/ui/models/SettingsRowsModel.js', 'Export', 'persisted advancedGroup and section id for diagnostics; the displayed heading reads settings.group.Export'],
  ['src/ui/highResArt.js', 'Auto', 'ART_AUTO is a persisted resolution choice sentinel; renderer labels are separate from the viewport preset face'],
  ['src/ui/models/SettingsRowsModel.js', 'Auto', 'persisted uiScale/textSize option ids and defaults; both displayed choices explicitly read settings.viewPreset.auto'],
  ['src/ui/screens/settings.js', 'Game rules', 'category key and selected-category comparison; CATEGORY_LABELS renders gameProfile.settings.title'],

  ['src/ui/components/card.js', 'Evade', 'the Evade stat granted on a stance change; not the Evade stance name row'],
  ['src/ui/components/damageReceipt.js', 'Against', 'leading word of the per-target damage receipt scope line; not the Core Smash stance-matchup sentence'],
  ['src/ui/components/card.js', 'Spell', 'the card face camp subtype and range-name table; not the deck editor stance label'],
  ['src/ui/components/collectibleCard.js', 'Consumable', 'a potion usage line on the collectible card; not the deck editor stance label'],
  ['src/ui/components/armouryInventory.js', 'Consumable', 'an inventory category id compared against row data; not copy'],
  ['src/ui/screens/deckEditor.js', 'disabled', 'DOM attribute name; not reaction switch copy'],
  ['src/ui/audio.js', 'disabled', 'stored music status value; not the optional reaction switch face'],
  ['src/ui/components/holdconfirm.js', 'disabled', 'stored hold mode; not reaction switch copy'],
  ['src/ui/components/optionDecision.js', 'disabled', 'stored hold mode; not reaction switch copy'],
  ['src/ui/models/CombatToolsModel.js', 'Small', 'stable log size id; its rendered face reads combat.log.size.small'],
  ['src/ui/models/CombatToolsModel.js', 'Medium', 'stable log size id; its rendered face reads combat.log.size.medium'],
  ['src/ui/models/CombatToolsModel.js', 'Large', 'stable log size id; its rendered face reads combat.log.size.large'],
  ['src/ui/models/WireframeChoiceModel.js', 'Medium', 'wireframe preview size, separate from the combat log size'],
  ['src/ui/screens/combat.js', 'disabled', 'HTML disabled attribute; not reaction switch copy'],
  ['src/ui/screens/combat.js', 'Upcast', 'ordinary hand-card upcast control, separate from the reaction option tier sentence'],
  ['src/ui/screens/settings.js', 'enabled', 'stored prologue property key; not reaction switch copy'],
  ['src/ui/components/friendlyTargets.js', 'Target', 'friendly-target accessibility prefix; not the numbered enemy target label row'],
  ['src/ui/components/combatantInspector.js', 'Skills', 'combatant active abilities section, separate from the player progression tab'],
  ['src/ui/components/overlay.js', 'Class', 'combat HUD identity field, separate from the progression tab'],
  ['src/ui/screens/customize.js', 'Character', 'character creation fold, separate from the progression tab'],
  ['src/ui/components/illustratedCard.js', 'Georgia', 'CSS font-family fallback, not a displayed font-selection label'],
  ['src/ui/components/engravedIcon.js', 'Inter', 'CSS font-family identifier for standalone historical-glyph SVGs, not the lore font-selection label'],
  // Settings: category, advanced-group and topic ids. The faces read t('settings.group.*').
  ['src/ui/screens/settings.js', 'Audio', `category id (cat: 'Audio', GENERAL_GROUPS) and General › Audio's own subgroup; ${ID}`],
  ['src/ui/models/SettingsRowsModel.js', 'Audio', `category id (cat: 'Audio', GENERAL_GROUPS) and General › Audio's own subgroup; ${ID}`],
  ['src/ui/screens/settings.js', 'Deck', `advancedGroup id and RELEASE_ADVANCED_GROUP_IDS; ${ID}`],
  ['src/ui/models/SettingsRowsModel.js', 'Deck', `advancedGroup id and RELEASE_ADVANCED_GROUP_IDS; ${ID}`],
  ['src/ui/screens/settings.js', 'Range', `advanced-group id and RELEASE_ADVANCED_GROUP_IDS; the heading reads settings.group.Range; ${ID}`],
  ['src/ui/models/RangeSettingsModel.js', 'Range', `advancedGroup id; the heading reads settings.group.Range; ${ID}`],
  ['src/ui/screens/settings.js', 'Map', `advanced-group id and RELEASE_ADVANCED_GROUP_IDS; the heading reads settings.group.Map; ${ID}`],
  ['src/ui/models/SettingsRowsModel.js', 'Map', `advancedGroup id; the heading reads settings.group.Map; ${ID}`],
  ['src/ui/models/AdvancedSettingsGroups.js', 'Map', `advanced-section id compared for topic routing; ${ID}`],
  ['src/ui/models/AdvancedSettingsGroups.js', 'Developer', `advanced-section id compared for topic routing; ${ID}`],
  ['src/ui/screens/settings.js', 'Developer', `advanced-group id; the heading reads settings.group.Developer; ${ID}`],
  ['src/ui/models/SettingsRowsModel.js', 'Developer', `advancedGroup id; the heading reads settings.group.Developer; ${ID}`],
  ['src/ui/screens/settings.js', 'Interface', `advancedGroup id; and General › Display's own "Interface" subgroup, a different heading from Advanced › Interface`],
  ['src/ui/models/SettingsRowsModel.js', 'Interface', `advancedGroup id; and General › Display's own "Interface" subgroup, a different heading from Advanced › Interface`],
  ['src/ui/screens/settings.js', 'Changelog', `advanced-group id and a stored category value; ${ID}`],
  ['src/ui/screens/settings.js', 'About', `advanced-group id and a stored category value; ${ID}`],
  ['src/ui/screens/settings.js', 'Move', 'the opening-scene reorder buttons\' aria ("Move <scene> up"), not the formation Move confirm'],
  ['src/ui/screens/settings.js', 'Copied', '"Copied <what>." is the export status sentence, not the Copy button face (that reads common.copied)'],
  ['src/ui/models/AdvancedSettingsGroups.js', 'Interface', `advanced-group id; ${ID}`],
  ['src/ui/models/WireframeChoiceModel.js', 'Modals', `layout family id, persisted (tests/uistrings-stable-ids.test.mjs); ${ID}`],
  ['src/ui/models/WireframeChoiceModel.js', 'Menus', `layout family id, persisted; ${ID}`],
  ['src/ui/models/WireframeChoiceModel.js', 'Scenes', `layout family id, persisted; ${ID}`],
  ['src/ui/models/LoreTypeModel.js', 'IM Fell English', 'dev-era stored loreFace value mapped to its id (legacy read)'],
  ['src/ui/models/LoreTypeModel.js', 'EB Garamond', 'dev-era stored loreFace value mapped to its id (legacy read)'],
  ['src/ui/models/LoreTypeModel.js', 'Cormorant Garamond', 'dev-era stored loreFace value mapped to its id (legacy read)'],
  ['src/ui/models/LoreTypeModel.js', 'Crimson Pro', 'dev-era stored loreFace value mapped to its id (legacy read)'],
  ['src/ui/models/LoreTypeModel.js', 'Libre Baskerville', 'dev-era stored loreFace value mapped to its id (legacy read)'],
  ['src/ui/models/CombatantInspectorSections.js', 'Poise', `meter id list (INSPECTOR_PREVIEW_METERS); ${ID}`],
  ['src/ui/components/tooltipGlossary.js', 'Poise', 'glossary term matched against rules text, which content owns; a lookup key'],
  ['src/ui/previews/tooltipReviewScene.js', 'Cards', 'dev review scene category id, compared with ==='],
  ['src/ui/previews/tooltipReviewScene.js', 'Exhaust', 'dev review scene\'s sample keyword tooltip (a card keyword, not the combat pile)'],
  // The same English word naming a different thing. Rewording the row must NOT move these.
  ['src/ui/components/combatantOverhead.js', 'Inspect', 'combatant overhead inspection names a combatant, not the Reading Desk card inspection action'],
  ['src/ui/components/offlinePlay.js', 'All', 'the save-import replacement warning begins with All slots; it is not the collection filter'],
  ['src/ui/input.js', 'Inspect', 'global input binding label, separate from the Reading Desk card action'],
  ['src/ui/screens/equipment.js', 'Hand', 'the Armoury Resources table\'s hand-size line, not the Stats preview "Hand" topic title'],
  ['src/ui/components/formationMovement.js', 'Move to', 'formation cell movement confirmation and action cost, not the Armoury action that moves an item to an equipment slot'],
  ['src/ui/screens/equipment.js', 'Poise', '"Poise <n>" is an item\'s poise threshold, not the Stats preview line'],
  ['src/ui/input.js', 'Deck', 'control-bar short for Open Armoury (Deck); no migrated row names this action (the Armoury tab is "Cards")'],
  ['src/ui/components/menuComponents.js', 'Off', 'a menu switch pill\'s own On/Off state, not the Blur and shadows Off choice'],
  ['src/ui/models/HudQuickSettingsModel.js', 'Off', 'the quick-settings tile\'s own On/Off state, not the Blur and shadows Off choice'],
  ['src/ui/screens/settings.js', 'Off', 'the scene toggle button\'s own On/Off state, not the Blur and shadows Off choice'],
  ['src/ui/models/SmithSelectionModel.js', 'Discard', 'a card upgrade\'s discard value ("Discard +1"), not the combat Discard pile'],
  ['src/ui/screens/combat.js', 'Poise', 'the stat meter and resistance sentence name the Poise stat; statsPreview.overview.poise labels one preview line'],
  ['src/ui/screens/customize.js', 'Poise', 'character creation\'s Poise stat card, not the Stats preview line'],
  ['src/ui/components/creationCards.js', 'Poise', 'character creation\'s Poise chip, not the Stats preview line'],
  ['src/ui/components/equipmentCard.js', 'Requires', 'parses an attribute requirement string prefix from the card model; not the creation feat lock copy'],
  ['src/ui/screens/customize.js', 'Edit', 'sprite disclosure accessibility sense for a portrait field; not the review step edit label'],
  ['src/ui/screens/settings.js', 'Edit', 'scene editor button accessible name; not the creation review edit label'],
];

const stripComments = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (line, lead) => lead + ' '.repeat(line.length - lead.length));
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
  entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith('.js') ? [join(dir, entry.name)] : []));
const reEscape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** text → the row ids and forms that author it. A {token} row contributes the text before its first token. */
function migratedTexts(ids = migratedIds()) {
  const texts = new Map();
  for (const row of uiStrings) {
    if (!ids.has(row.id)) continue;
    for (const form of ['short', 'full', 'tip']) {
      const text = row[form];
      if (typeof text !== 'string' || !text.trim()) continue;
      const lead = text.split(/\{\w+\}/)[0].trim();
      if (lead.length < 3) continue;
      if (!texts.has(lead)) texts.set(lead, []);
      texts.get(lead).push(`${row.id}.${form}`);
    }
  }
  return texts;
}

// Compiled once, swept once: both assertions below read the same hits.
let swept;
function sweep(ids = null) {
  if (!ids && swept) return swept;
  const patterns = [...migratedTexts(ids ?? migratedIds())].map(([text, rows]) => ({
    text, rows, re: new RegExp(`(?<=['"\`>])${reEscape(text)}(?=['"\`<]| ?\\$\\{| ['"\`])`),
  }));
  const hits = [];
  for (const path of walk(join(ROOT, 'src/ui'))) {
    const file = relative(ROOT, path).split('\\').join('/');
    const lines = stripComments(readFileSync(path, 'utf8')).split('\n');
    lines.forEach((line, index) => {
      for (const { text, rows, re } of patterns) {
        if (line.includes(text) && re.test(line)) hits.push({ file, line: index + 1, text, rows, source: line.trim().slice(0, 120) });
      }
    });
  }
  if (!ids) swept = hits;
  return hits;
}

test('the sweep has rows to sweep', () => {
  assert.ok(migratedTexts().size > 100, 'the migrated-row list came back nearly empty');
});

test('all 25 compact Armament rows remain covered independently of origin/dev', () => {
  const frozen = frozenMigrationIds(1578);
  assert.equal(new Set(frozen).size, 25, 'retain every authored Armament row after promotion');
  for (const id of frozen) assert.ok(uiStrings.some(row => row.id === id), `missing authored row ${id}`);
  const permanent = migratedTexts(permanentMigratedIds());
  assert.ok(permanent.get('Move to')?.includes('armoury.action.moveTo.short'),
    'the semantic formation allowance must still be checked after the branch delta becomes empty');
});

test('all 35 Progression hub rows remain protected after origin/dev contains the migration', () => {
  const frozen = frozenMigrationIds(1671);
  assert.equal(new Set(frozen).size, 35, 'retain every row authored for the Progression hub');
  for (const id of frozen) assert.ok(uiStrings.some(row => row.id === id), `missing authored row ${id}`);
  // The permanent list alone simulates an empty branch delta or missing origin/dev.
  const permanent = migratedTexts(permanentMigratedIds());
  assert.ok(permanent.get('Progression')?.includes('progression.title.short'),
    'protect the title and its distinct settings-group ID allowance after promotion');
  assert.ok(permanent.get('Character')?.includes('progression.tab.character.short'));
  assert.ok(permanent.get('Skills')?.includes('progression.tab.skills.short'));
  assert.ok(permanent.get('Associated cards')?.includes('progression.cards.short'),
    'protect the hub inspection copy independently of git branch state');
});

test('all three enemy target rows remain protected independently of origin/dev', () => {
  const frozen = frozenMigrationIds(1651);
  assert.deepEqual([...frozen].sort(), [
    'combat.enemyTarget.choose', 'combat.enemyTarget.health', 'combat.enemyTarget.label',
  ], 'retain every authored target picker row, without duplicate IDs');
  const permanentIds = permanentMigratedIds();
  for (const id of frozen) {
    assert.ok(permanentIds.has(id), `missing permanent coverage for ${id}`);
    assert.ok(uiStrings.some(row => row.id === id), `missing authored row ${id}`);
  }
  // The permanent list alone simulates an empty branch delta or missing origin/dev.
  const permanent = migratedTexts(permanentIds);
  assert.ok(permanent.get('Choose an enemy target')?.includes('combat.enemyTarget.choose.full'));
  assert.ok(permanent.get('Target')?.includes('combat.enemyTarget.label.full'),
    'the distinct friendly-target accessibility allowance must remain checked after promotion');
  // Health starts with a value token, so it has no literal prefix to sweep.
  // Its live renderer must still read that authored row rather than rebuild it.
  const picker = stripComments(readFileSync(join(ROOT, 'src/ui/components/enemyTargetPicker.js'), 'utf8'));
  for (const id of frozen) assert.ok(picker.includes(`UiFullText('${id}'`), `target picker must consume ${id}`);
  const health = uiStrings.find(row => row.id === 'combat.enemyTarget.health');
  assert.match(health.full, /\{hp\}.*\{maxHp\}/, 'the authored health row retains both live values');
});

test('all 19 reaction and log rows remain covered after promotion, including token-first prices', () => {
  const frozen = frozenMigrationIds(1767), permanent = permanentMigratedIds();
  assert.equal(new Set(frozen).size, 19);
  for (const id of frozen) {
    assert.ok(permanent.has(id), `missing permanent coverage for ${id}`);
    assert.ok(uiStrings.some(row => row.id === id), `missing authored row ${id}`);
  }
  // The price chips are built by the card option summary model the reaction tiles render, so the row is read there.
  const renderer = ['src/ui/components/reactionChoiceModal.js', 'src/ui/models/CardOptionSummaryModel.js']
    .map(file => stripComments(readFileSync(join(ROOT, file), 'utf8'))).join('\n');
  for (const id of ['combat.reaction.sp', 'combat.reaction.mp']) {
    assert.ok(renderer.includes(`t('${id}',`), `the token-first price must still consume ${id}`);
    assert.match(uiStrings.find(row => row.id === id).short, /\{amount\}/);
  }
});

test('no src/ui literal repaints a row #1489 moved into uiStrings.csv', () => {
  const allowed = new Set(ALLOWED.map(([file, text]) => `${file}\u0000${text}`));
  const shadows = sweep().filter((hit) => !allowed.has(`${hit.file}\u0000${hit.text}`));
  assert.deepEqual(shadows.map((hit) => `${hit.file}:${hit.line} "${hit.text}" (${hit.rows[0]}) — ${hit.source}`), [],
    'each of these paints the old words of a migrated row: route it through t(), or allowlist it with a reason');
});

test('every allowance still matches something, and gives a reason', () => {
  const hits = sweep();
  for (const [file, text, reason] of ALLOWED) {
    assert.ok(reason && reason.length > 10, `${file} "${text}" has no reason`);
    assert.ok(hits.some((hit) => hit.file === file && hit.text === text), `${file} "${text}" is allowlisted but no longer appears — drop it`);
  }
});


test('shared controls and hidden intent copy remain protected after promotion', () => {
  const ids = frozenMigrationIds('common-controls');
  assert.equal(ids.length, 27);
  for (const id of ids) {
    assert.ok(permanentMigratedIds().has(id), id);
    assert.ok(uiStrings.some(row => row.id === id), id);
  }
  const texts = migratedTexts(permanentMigratedIds());
  assert.ok(texts.get('Exact move, damage, and effects unread.')?.includes('combat.targetHud.unknown.short'));
  assert.ok(texts.get('Choose')?.includes('common.chooseNamed.short'));
});


test('Smash matchup copy and its semantic allowance survive an empty branch delta', () => {
  const ids = frozenMigrationIds('smash-stance-rule');
  assert.deepEqual(ids, ['card.smash.matchupClause']);
  const permanent = permanentMigratedIds();
  assert.ok(permanent.has(ids[0]));
  assert.ok(uiStrings.some(row => row.id === ids[0]));
  assert.ok(migratedTexts(permanent).get('Against')?.includes('card.smash.matchupClause.full'));
  const file = 'src/ui/components/damageReceipt.js';
  const hits = sweep(permanent);
  assert.ok(hits.some(hit => hit.file === file && hit.text === 'Against'
    && hit.rows.includes('card.smash.matchupClause.full')));
  assert.ok(ALLOWED.some(([allowedFile, text, reason]) => allowedFile === file && text === 'Against'
    && reason.includes('not the Core Smash stance-matchup sentence')));
});

test('all Core-default migration rows and semantic allowances survive an empty branch delta', () => {
  const frozen = frozenMigrationIds('core-profile');
  assert.equal(frozen.length, 97, 'retain all95 added rows and both migrated Deck Editor rows from PR2023');
  assert.equal(new Set(frozen).size, 97, 'each migration row is frozen once');
  const permanent = permanentMigratedIds();
  for (const id of frozen) {
    assert.ok(permanent.has(id), `missing permanent coverage for ${id}`);
    assert.ok(uiStrings.some(row => row.id === id), `missing authored row ${id}`);
  }
  assert.ok(frozen.includes('deckEditor.cancel') && frozen.includes('deckEditor.keys'),
    'existing rows migrated by the feature retain coverage alongside added rows');
  const texts = migratedTexts(permanent);
  assert.ok(texts.get('Game rules')?.includes('gameProfile.settings.title.short'));
  assert.ok(texts.get('Auto')?.includes('settings.viewPreset.auto.short'));
  // Supplying only frozen IDs simulates origin/dev already containing every
  // feature row, or a checkout with no remote history. No branch delta helps.
  const hits = sweep(permanent);
  for (const [file, text] of ALLOWED) {
    assert.ok(hits.some(hit => hit.file === file && hit.text === text),
      `${file} "${text}" must remain checked even after the branch delta disappears`);
  }
});

test('all Console copy remains protected after its branch delta disappears', () => {
  const ids = frozenMigrationIds(2284), permanent = permanentMigratedIds();
  assert.equal(ids.length, 15); assert.equal(new Set(ids).size, 15);
  for (const id of ids) {
    assert.ok(permanent.has(id), id);
    assert.ok(uiStrings.some(row => row.id === id), id);
  }
  const texts = migratedTexts(permanent);
  assert.ok(texts.get('Console')?.includes('debugChrome.console.short'));
  assert.ok(texts.get('Export')?.includes('common.export.short'));
  assert.ok(texts.get('Text selected. Touch and hold to copy, or use your copy shortcut. Live updates are paused until you reopen Console.')?.includes('debugChrome.consoleManualCopy.full'));
});

test('builder and lifecycle copy retain migration coverage without a branch delta', () => {
  const ids = frozenMigrationIds('card-art-builder-lifecycle'), permanent = permanentMigratedIds();
  assert.equal(ids.length, 73); assert.equal(new Set(ids).size, 73);
  for (const id of ids) {
    assert.ok(permanent.has(id), id);
    assert.ok(uiStrings.some(row => row.id === id), id);
  }
  const texts = migratedTexts(permanent);
  assert.ok(texts.get('Reviewed')?.includes('cardArtBuilder.modeReviewed.short'));
  assert.ok(texts.get('Reviewed')?.includes('cardArtBuilder.reviewedCard.full'));
  assert.ok(texts.get('The')?.includes('status.lifecycle.perTurnEnd.full'));
  const renderer = stripComments(readFileSync(join(ROOT, 'src/ui/tools/cardArtReview.js'), 'utf8'));
  assert.ok(renderer.includes("UiFullText('cardArtBuilder.reviewedCard'"), 'review checkbox accessibility copy uses the authored row');
});

test('Reviewed allowance permits only the persisted style enum and rejects displayed copy', () => {
  const file = 'src/ui/cardArtStyle.js';
  const assertSemanticOnly = source => {
    const remaining = stripComments(source).replace(/export const CARD_ART_REVIEWED = 'Reviewed';/, '');
    assert.deepEqual(remaining.match(/(?<=['"`>])Reviewed(?=['"`<]| ?\$\{| ['"`])/g) || [], [],
      'Reviewed is allowed only as the persisted artwork-style identifier');
  };
  const source = readFileSync(join(ROOT, file), 'utf8');
  assertSemanticOnly(source);
  for (const regression of ["const label = 'Reviewed';", "const markup = '<button>Reviewed</button>';", 'const aria = `Reviewed ${name}`;']) {
    assert.throws(() => assertSemanticOnly(source + '\n' + regression), /Reviewed is allowed only as/,
      'visible review copy must remain in uiStrings');
  }
});


test('Export exceptions permit only stored section keys and reject visible labels', () => {
  const files = ['src/ui/screens/settings.js', 'src/ui/models/SettingsRowsModel.js', 'src/ui/models/AdvancedSettingsGroups.js'];
  const assertSemanticOnly = (file, source) => {
    const code = stripComments(source);
    const remaining = file.endsWith('/settings.js') || file.endsWith('/SettingsRowsModel.js')
      ? code.replace(/\b(?:advancedGroup|id):\s*'Export'/g, '')
      : code.replace(/\bsection\s*===\s*'Export'/g, '');
    assert.deepEqual(remaining.match(/(?<=['"`>])Export(?=['"`<]| ?\$\{| ['"`])/g) || [], [], `${file}: Export is allowed only as a semantic section key`);
  };
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assertSemanticOnly(file, source);
    assert.throws(() => assertSemanticOnly(file, source + "\nconst regression = { label: 'Export' };"),
      /Export is allowed only as a semantic section key/, 'a visible Export label must use its catalog row');
    assert.throws(() => assertSemanticOnly(file, source + "\nconst regressionHTML = '<button>Export</button>';"),
      /Export is allowed only as a semantic section key/, 'visible Export markup must use its catalog row');
  }
});
