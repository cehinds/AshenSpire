import { ACTION_SIGILS, SCHOOL_SIGILS, TRADITION_SIGILS } from '../../content/combatSigils.js';
import extraShapes from './cardIconExtraShapes.json' with { type: 'json' };
import lookWords from '../../model/cardTypeLook.json' with { type: 'json' };

const ACTION_PREFIX = 'action:';
const TRADITION_PREFIX = 'tradition:';
const FALLBACK_ICON = 'skill';
const TAG_SEPARATOR = ':';
const TRADITION_TAG_PREFIX = 'tradition:';
const BLOCK_TAG = 'effect:block';
const BARRIER_TAG = 'effect:barrier';
const PRECISION_TAG = 'effect:precision';
const TARGETING_AREA_TAG = 'targeting:area';
const TARGETING_ALL_ENEMIES_TAG = 'targeting.allEnemies';
const DELIVERY_AREA_TAG = 'delivery:area';
const EVADE_KEYS = ['evade', 'evasion', 'dodge'];
const ATTACK_KEYS = ['slashing', 'blade'];
// The defense badge's reticle; card-rail precision tags (status:precision) keep the ranged alias.
const FIXED_ICONS = Object.freeze({
  [PRECISION_TAG]: 'precision',
  [BLOCK_TAG]: 'guard',
  [BARRIER_TAG]: 'force',
  [TARGETING_AREA_TAG]: 'aoe',
  [TARGETING_ALL_ENEMIES_TAG]: 'aoe',
  [DELIVERY_AREA_TAG]: 'aoe',
});

const FORCE_SHAPE = '<path d="M16 2 30 16 16 30 2 16Zm0 6-8 8 8 8 8-8Z"/><circle cx="16" cy="16" r="4"/>';
const SHAPES_BLUNT = '<path d="M5 2h22v12H5Zm8 14h6v15h-6Z"/>';
const COUNTER_SHAPE = ACTION_SIGILS.counter.shape; // the Counter action's reply glyph

// Original solid silhouettes, matching the approved B footer treatment.
const SHAPES = Object.freeze({
  evade: '<path d="M7 2h13l-2 12 4 6 7 3 2 5-2 3H13L2 25l2-8Zm1 5-1 4 10 2 1-4ZM5 21l-1 3 10 5h14v-3H15Z"/>',
  precision: '<path d="M14 1h4v6h-4Zm0 24h4v6h-4ZM1 14h6v4H1Zm24 0h6v4h-6Z"/><path d="M16 6a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z"/><circle cx="16" cy="16" r="2.5"/>',
  earth: SCHOOL_SIGILS.earth.shape,
  fire: '<path d="M18 1c4 9-5 11-1 16 4-2 6-6 6-10 12 14 9 24-7 24C1 31-2 19 9 10c-1 6 1 9 4 9-4-9 3-13 5-18ZM16 21c-7 7-3 9 0 9s8-4 0-9Z"/>',
  ritual: '<path d="M16 2 31 28H1Zm0 7L7 25h18Z"/><circle cx="16" cy="19" r="4"/>',
  power: '<path d="m16 1 4 9 10 2-7 7 1 11-8-5-8 5 1-11-7-7 10-2Z"/>',
  ...extraShapes,
  skill: '<path d="m16 2 5 9 9 5-9 5-5 9-5-9-9-5 9-5Zm0 9-5 5 5 5 5-5Z"/>',
  bleed: '<path d="M16 1C13 8 5 15 5 21a11 11 0 0 0 22 0C27 15 19 8 16 1ZM9 21h3c0 4 2 5 5 5v3c-5 0-8-3-8-8Z"/>',
  frost: '<path d="M14 1h4v8l6-5 3 3-8 7 10-1v4l-10 1 8 7-3 3-6-7v10h-4V21l-7 7-3-3 8-7-10-1v-4l10 1-8-7 3-3 7 5Z"/>',
  lightning: '<path d="M18 1 3 19h11l-2 12L30 12H18l4-11Z"/>',
  force: FORCE_SHAPE,
  // Flux (Ward) shares the diamond-and-dot glyph with Force; Impact reuses the blunt Poise hammer.
  flux: FORCE_SHAPE,
  impact: SHAPES_BLUNT,
  // The Counter badge's riposte: a shield with a return arrow cut out, distinct from every stance sigil.
  riposte: '<path d="M16 1 29 6v10c0 7-13 15-13 15S3 23 3 16V6Zm-6 12h7V9l8 7-8 7v-4h-7Z"/>',
  // The Reflect badge's mirror: a diamond frame with a glint (owner 2026-10-31).
  reflect: '<path d="M16 1 29 16 16 31 3 16Zm0 6L8 16l8 9 8-9Z"/><path d="m12 15 3-3 2 2-3 3Z"/>',
  reaction: '<path d="M16 4a12 12 0 1 0 12 12h-4a8 8 0 1 1-8-8Z"/>',
  counterstrike: COUNTER_SHAPE,
  alteration: SCHOOL_SIGILS.alteration.shape,
  illusion: '<path d="M1 16Q16-3 31 16 16 35 1 16Zm8 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0Z"/><circle cx="16" cy="16" r="4"/>',
  divine: '<path d="m16 0 3 7 7-4-1 8 7 5-7 4 1 9-7-5-3 8-3-8-7 5 1-9-7-4 7-5-1-8 7 4Z"/>',
  decay: '<path d="M16 14C6 17 1 9 7 3l6 8ZM18 14l2-11c9 0 13 10 3 13ZM17 19l8 8c-5 8-17 5-15-5Z"/><circle cx="16" cy="16" r="4"/>',
  slashing: '<path d="M26 1h5C26 16 16 24 1 31l5-7C16 17 23 8 26 1Zm2 15 3 3-10 11-3-3Z"/>',
  piercing: '<path d="m28 1 3 3-9 16-4-4ZM15 13l10 10-3 3-10-10ZM4 25l10-10 4 4L8 29H4Z"/>',
  blunt: SHAPES_BLUNT,
  guard: '<path d="M16 2 29 7v10c0 7-13 14-13 14S3 24 3 17V7Zm-2 8v8H8v4h16v-4h-6v-8Z"/>',
  // Weakness chips (SPEC 5.3): marks for the triggers no card face carries yet.
  poison: '<path d="M16 1C13 8 6 14 6 21a10 10 0 0 0 20 0C26 14 19 8 16 1ZM10 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM18 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM13 26h6v-2h-6Z"/>',
  paralysis: '<path d="M16 2a14 14 0 1 0 0 28 14 14 0 0 0 0-28Zm0 4a10 10 0 1 1 0 20 10 10 0 0 1 0-20Z"/><path d="M18 8 10 18h5l-1 6 8-10h-5Z"/>',
  cracked: '<path d="M16 2 29 7v10c0 7-13 14-13 14S3 24 3 17V7Zm-1 5 3 6-4 3 4 6-2 3-5-7 3-3-4-6Z"/>',
  guile: '<path d="M2 7q14 8 28 0v12L19 30l-3-9-3 9L2 19Zm4 6v5l6 1v-4Zm20 0-6 2v4l6-1Z"/>',
  // Expanding shockwave arcs for Area of Effect / Wave cards.
  aoe: '<circle cx="7" cy="16" r="3.5"/><path d="M14 9a10 10 0 0 1 0 14l-2.6-2.2a6.6 6.6 0 0 0 0-9.6ZM20 5a16 16 0 0 1 0 22l-2.6-2.2a12.6 12.6 0 0 0 0-17.6ZM26 2a21 21 0 0 1 0 28l-2.6-2.2a17.6 17.6 0 0 0 0-23.6Z"/>',
});

const ALIASES = Object.freeze({ fire:'fire', burn:'fire', cold:'frost', arcane:'force', psychic:'illusion', alternation:'alteration', sacred:'divine', holy:'divine', necrotic:'decay', crimsonBlight:'decay', necroticBlight:'decay', blight:'decay', blood:'bleed', gorefire:'fire', blade:'slashing', pierce:'piercing', heavy:'blunt', starstone:'force', astral:'force', venom:'decay', oath:'divine', weak:'lightning', vulnerable:'guard', staggered:'blunt', poise:'blunt', precision:'ranged', cleave:'attack', counter:'counter', flourish:'skill', prepared:'guile', concealed:'guile', ash:'guile', area:'aoe', allEnemies:'aoe', aoe:'aoe', wave:'aoe' });

function actionIconIdFor(id, fromSigils = false)
{
  const drawnFromSigils = fromSigils ? Boolean(ACTION_SIGILS[id]) : ACTION_SIGILS[id]?.solid;
  return drawnFromSigils ? ACTION_PREFIX + id : id;
}

// The card category's own mark always comes from the Sigils list.
function isCategoryTag(tag)
{
  return tag.id.startsWith(lookWords.categoryTagPrefix);
}

function namedIconKey(tag)
{
  const key = tag.id.split(TAG_SEPARATOR).at(-1);
  if (key === 'physical')
  {
    return 'guard';
  }
  if (EVADE_KEYS.includes(key))
  {
    return 'evade';
  }
  return ATTACK_KEYS.includes(key) ? 'attack' : ALIASES[key] || key;
}

function rawIconIdFor(tag)
{
  if (tag.id.startsWith(TRADITION_TAG_PREFIX))
  {
    const tradition = tag.id.slice(TRADITION_TAG_PREFIX.length);
    return TRADITION_SIGILS[tradition]?.shape ? TRADITION_PREFIX + tradition : FALLBACK_ICON;
  }
  return FIXED_ICONS[tag.id] || actionIconIdFor(namedIconKey(tag), isCategoryTag(tag));
}

/** The SVG body drawn for an icon id (a built-in shape, an action or a tradition sigil). */
export function IconMarkup(iconId)
{
  if (iconId.startsWith(ACTION_PREFIX))
  {
    return ACTION_SIGILS[iconId.slice(ACTION_PREFIX.length)].shape;
  }
  if (iconId.startsWith(TRADITION_PREFIX))
  {
    return TRADITION_SIGILS[iconId.slice(TRADITION_PREFIX.length)].shape;
  }
  return SHAPES[iconId] || SHAPES[FALLBACK_ICON];
}

function builtInIconIds()
{
  const solidActions = Object.keys(ACTION_SIGILS).filter(key => ACTION_SIGILS[key].solid);
  return [
    ...Object.keys(SHAPES),
    ...solidActions.map(key => ACTION_PREFIX + key),
    ...Object.keys(TRADITION_SIGILS).map(key => TRADITION_PREFIX + key),
  ];
}

// Icons drawing the same shape count as one icon, so the first id in the library names it.
const CANONICAL_BY_MARKUP = new Map();
for (const iconId of builtInIconIds())
{
  const markup = IconMarkup(iconId);
  if (markup && !CANONICAL_BY_MARKUP.has(markup))
  {
    CANONICAL_BY_MARKUP.set(markup, iconId);
  }
}

/** Every built-in icon id, one per distinct shape, in library order. */
export function BuiltInIcons()
{
  return [...CANONICAL_BY_MARKUP.values()];
}

/** Every built-in icon id with its SVG body, for Studio's icon search. */
export const BuiltInIconShapes = Object.freeze(
  Object.fromEntries(
    BuiltInIcons().map(iconId => [iconId, IconMarkup(iconId)]),
  ),
);

/** The icon a tag shows when no assignment names one: one id per distinct shape. */
export function IconIdFor(tag)
{
  const iconId = rawIconIdFor(tag);
  return CANONICAL_BY_MARKUP.get(IconMarkup(iconId)) || iconId;
}

/** The id that names an icon's shape, so two ids drawing one shape count as the same icon. */
export function CanonicalIconId(iconId)
{
  return CANONICAL_BY_MARKUP.get(IconMarkup(iconId)) || iconId;
}

export function ShapeFor(tag)
{
  return IconMarkup(IconIdFor(tag));
}

/** True when the tag id has its own mark (not the generic Skill fallback). */
export function HasTagSymbol(tagId)
{
  const genericMarks = [
    SHAPES.skill,
    ACTION_SIGILS.skill.shape,
    ACTION_SIGILS.spell.shape,
  ];
  return !genericMarks.includes(ShapeFor({ id: tagId }));
}
