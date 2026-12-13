import inspector from '../../../games/ashenspire/ui/settings/inspector.json' with { type: 'json' };
// W1w combatant inspector (CURRENT-SPECIFICATION, Inspector W1w). One ordered,
// DOM-free projection for the door and the edge tray: summary (HP, intent,
// defense), current state, previous actions newest first, known abilities,
// known traits, lore last. Every section says whether it is `known`, `none`
// (known to be empty) or `unknown` (not revealed); the two empty states never
// share wording. The preview carries the name and the pool meters (HP, MP,
// Poise) beside the sprite.

import { t } from '../strings.js';
import { combatIntentStance } from '../../model/combatIntentVisibility.js';

export const INSPECTOR_SECTION_ORDER = Object.freeze(inspector.sectionOrder);

// The side preview's meters, in stack order (owner follow-up: restore the
// HP/MP/Poise meters the tray lost). HP is shown whenever the subject has it;
// MP and Poise only when the combatant actually has that pool (max > 0).
export const INSPECTOR_PREVIEW_METERS = Object.freeze(inspector.previewMeters);

// The inspector's resource rows carry the engine's short labels (they key the meter tone); the player reads the word.
const RESOURCE_WORDS = Object.freeze(inspector.resourceWords);
export function ResourceWord(label) { return RESOURCE_WORDS[label] || label; }

export function previewMeters(resources = []) {
  return INSPECTOR_PREVIEW_METERS
    .map((label) => resources.find((r) => r.label === label))
    .filter((r) => r && (r.label === 'HP' || Number(r.max) > 0))
    .map((r) => Object.freeze({ ...r }));
}

const freezeRows = (rows) => Object.freeze(rows.map((row) => Object.freeze({ value: '', detail: '', ...row })));
const disclose = (rows) => (rows == null
  ? { knowledge: 'unknown', rows: freezeRows([]) }
  : { knowledge: rows.length ? 'known' : 'none', rows: freezeRows(rows) });

// `text(id, tokens)` is the copy lookup (the caller passes strings.js `t`):
// every title and label is a uiStrings.csv row, and this model stays free of
// both the DOM and the table.
export function projectCombatantInspector(subject, text = (id) => id) {
  if (!subject?.name) throw new Error('combatant inspector requires a named subject');
  const resources = subject.resources || [];
  const hp = resources.find((r) => r.label === 'HP') || null;
  const block = resources.find((r) => r.label === t('combat.protection.block'));
  const intent = subject.intent?.hidden && subject.intent.knowledgeRead ? {
    name: ['?', 'Attack?', 'Magic?', 'Preparing?'].includes(subject.intent.name) ? subject.intent.name : '?',
    detail: 'Exact action unread. Wisdom, Intelligence, character level and run Perception improve intent reads.',
  } : subject.intent?.hidden ? {
    name: `${combatIntentStance(subject.intent)} · Move hidden`,
    detail: 'Exact move, damage, and effects unread. Wisdom and Intelligence improve intent reads.',
  } : subject.intent;
  const summary = [
    hp && { label: text('inspector.summary.hp'), value: `${hp.value} / ${hp.max}` },
    ...resources.filter(r => r.label === 'SP').map(r => ({ label: ResourceWord('SP'), value: `${r.value} / ${r.max}` })),
    intent && { label: text('inspector.summary.intent'), value: intent.name, detail: intent.detail || '' },
    { label: text('inspector.summary.defense'), value: text('inspector.summary.block', { amount: block?.value ?? 0 }) },
    // The player's AC (SPEC: the combat HUD hides it, the inspect panel still lists it): the Evasion DC an enemy hit roll must reach.
    subject.ac && { label: text('combat.protection.ac'), value: String(subject.ac.value), detail: [
      subject.ac.evade ? text('combat.protection.acEvade', { value: subject.ac.evade }) : '',
      text('combat.protection.acBase', { value: subject.ac.base }),
    ].filter(Boolean).join(' · ') },
  ].filter(Boolean);
  // Current state: active pools other than HP/Block, then active effects. A
  // subject that lists its effects as abilities shows them there instead.
  const state = [
    ...resources
    .filter((r) => r.label !== 'HP' && r.label !== t('combat.protection.block') && (r.always || (r.max == null ? r.value > 0 : r.max > 0)))
      .map((r) => ({ ...(r.id ? { id: r.id } : {}), label: ResourceWord(r.label), value: r.max == null ? String(r.value) : `${r.value} / ${r.max}` })),
    ...(subject.abilities ? [] : (subject.statuses || []).map((s) => ({ label: s.name, detail: s.detail || '' }))),
  ];
  const abilityList = subject.abilities ?? subject.moveCards ?? subject.skills ?? null;
  const sections = {
    summary: { title: text(inspector.titles.summary), ...disclose(summary) },
    state: { title: text(inspector.titles.state), ...disclose(state) },
    // History arrives oldest first, as the engine records it.
    history: { title: text(inspector.titles.history), ...disclose(subject.history == null ? null
      : (inspector.historyNewestFirst ? [...subject.history].reverse() : subject.history).map((h) => ({ label: h.name, detail: h.detail || '' }))) },
    abilities: { title: subject.skillLabel || text(inspector.titles.abilities), ...disclose(abilityList == null ? null : abilityList.map((a) => ({ label: a.name || '' }))) },
    traits: { title: text(inspector.titles.traits), ...disclose(subject.traits == null ? null : subject.traits.map((trait) => ({ label: trait.name, detail: trait.detail || '' }))) },
    lore: { title: text(inspector.titles.lore), ...disclose(subject.lore == null ? null : subject.lore.map((line) => ({ label: line }))) },
  };
  return Object.freeze({
    preview: Object.freeze({
      name: subject.name,
      hp: hp ? Object.freeze({ ...hp }) : null,
      meters: Object.freeze(previewMeters(resources)),
    }),
    sections: Object.freeze(INSPECTOR_SECTION_ORDER.map((id) => Object.freeze({ id, ...sections[id] }))),
  });
}
