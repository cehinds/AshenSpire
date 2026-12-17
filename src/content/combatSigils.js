// Original monochrome marks. Identity comes from authored combat tags, never a card name or colour.
// Content may not import model/strings.js (tests/layering.test.mjs), so words come from uiStrings.
import { CARD_COMPONENTS } from './cardComponents.generated.js';
import { balanceCardSigils } from './generated/balanceCardSigils.js';
import { uiStrings } from './generated/uiStrings.js';

const SOLID_MARK = true;
const TAG_SYMBOLS = CARD_COMPONENTS.template.symbols.tags;
const TECHNIQUE_ID = 'technique';
const SKILL_ID = 'skill';
const SPELL_ID = 'spell';
const TRADITION_STRING_PREFIX = 'card.tradition.';
const TECHNIQUE_MARK_TEXT = Object.freeze(
  {
    label: 'Technique',
    help: 'A basic technique.',
  },
);

function uiRow(id)
{
  const row = uiStrings.find(entry => entry.id === id);
  if (!row?.short || !row.full)
  {
    throw new Error(`combatSigils: uiStrings row ${id} needs short and full text`);
  }
  return row;
}

function uiShortText(id)
{
  return uiRow(id).short;
}

function uiFullText(id)
{
  return uiRow(id).full;
}

function mark(label, shape, help, solid = false, color = '')
{
  return Object.freeze(
    {
      label,
      shape,
      help,
      solid,
      ...(color
        ? { color }
        : {}),
    },
  );
}

function sigilCatalog(marks)
{
  return Object.fromEntries(
    marks.map(row => [
      row.id.toLowerCase(),
      mark(
        row.label,
        row.shape,
        row.help,
        row.solid,
        row.color,
      ),
    ]),
  );
}

// The action marks are rows of balanceCardSigils (Studio's Sigils section), in list order.
export const ACTION_SIGILS = sigilCatalog(balanceCardSigils.marks);

/** Studio follows the Sigils section: the marks it holds replace the shipped list. */
export function SetActionSigilPreview(marks)
{
  balanceCardSigils.marks.splice(0, balanceCardSigils.marks.length, ...marks);
  for (const id of Object.keys(ACTION_SIGILS))
  {
    delete ACTION_SIGILS[id];
  }
  Object.assign(ACTION_SIGILS, sigilCatalog(marks));
}
export const SCHOOL_SIGILS = Object.freeze(
{
  frost: mark(
    'Frost',
    '<path d="M16 3v26M5 9l22 14M5 23 27 9M12 5l4 4 4-4M12 27l4-4 4 4"/>',
    'Frost magic.',
  ),
  fire: mark(
    'Fire',
    '<path d="M17 3c3 8-5 10-1 15 3-1 5-5 5-8 9 10 7 19-5 19C3 29 2 17 10 11c-1 6 2 8 3 8-3-8 4-10 4-16Z"/>',
    'Fire magic.',
  ),
  lightning: mark(
    'Lightning',
    '<path d="M19 3 7 18h9l-3 11 13-16h-9Z"/>',
    'Lightning magic.',
  ),
  force: mark(
    'Force',
    '<circle cx="6" cy="16" r="3"/><path d="M12 9q8 7 0 14M18 5q12 11 0 22M24 3q12 13 0 26"/>',
    'Force magic.',
  ),
  alteration: mark(
    'Alteration',
    TAG_SYMBOLS.alteration.svg.body,
    'Alteration magic, including earth and grounding.',
    SOLID_MARK,
  ),
  earth: mark(
    'Earth',
    TAG_SYMBOLS.earth.svg.body,
    'Earth magic.',
    SOLID_MARK,
  ),
  illusion: mark(
    'Illusion',
    '<path d="M2 16Q16 1 30 16 16 31 2 16Z"/><circle cx="16" cy="16" r="5"/><path d="m6 28 20-24"/>',
    'Illusion magic.',
  ),
  divine: mark(
    'Divine',
    '<circle cx="16" cy="16" r="8"/><path d="M16 4v24M4 16h24M7 7l3 3m12 12 3 3M7 25l3-3M22 10l3-3"/>',
    'Divine magic.',
  ),
  decay: mark(
    'Decay',
    '<path d="M26 5C9 2 3 10 7 22c12 4 20-2 19-17ZM7 25l14-14M12 20l-1-7m6 2 6 1M4 28h.01M27 25h.01"/>',
    'Decay magic.',
  ),
});

// A tradition's word and sentence are uiStrings rows named after its id.
function traditionMark(traditionId, shape)
{
  const stringId = TRADITION_STRING_PREFIX + traditionId;
  return mark(
    uiShortText(stringId),
    shape,
    uiFullText(stringId),
    SOLID_MARK,
  );
}

// Tradition marks stay apart from action marks so spell costs and triggers keep the spell camp.
export const TRADITION_SIGILS = Object.freeze(
{
  arcane: traditionMark(
    'arcane',
    '<path d="M16 1 30 9v14L16 31 2 23V9Zm0 5L6 12v8l10 6 10-6v-8Zm0 3 7 12H9Zm0 5-3 5h6Z"/>',
  ),
  divine: traditionMark(
    'divine',
    '<path d="M14 1h4v6h-4Zm0 24h4v6h-4ZM1 14h6v4H1Zm24 0h6v4h-6ZM4 6l2-2 5 5-2 2Zm17 17 2-2 5 5-2 2ZM4 26l5-5 2 2-5 5ZM21 9l5-5 2 2-5 5ZM16 8a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/>',
  ),
});

// Technique has no mark of its own: it wears the Skill mark under its own word.
export function mirrorSigil(id)
{
  if (id !== TECHNIQUE_ID)
  {
    return { id, mark: ACTION_SIGILS[id] };
  }
  const techniqueMark = Object.freeze(
    {
      ...ACTION_SIGILS[SKILL_ID],
      ...TECHNIQUE_MARK_TEXT,
    },
  );
  return { id: SKILL_ID, mark: techniqueMark };
}

// A Spell that mirrors a basic card shows the Spell mark and its basic's mark.
function mirroredBasicId(action, mirrors)
{
  if (action !== SPELL_ID)
  {
    return null;
  }
  const mirrorsBasic = mirrors !== SPELL_ID && Object.hasOwn(ACTION_SIGILS, mirrors);
  return mirrors === TECHNIQUE_ID || mirrorsBasic
    ? mirrors
    : null;
}

/** The first name that has an action mark, ignoring case; undefined when none does. */
export function firstMarkedType(names)
{
  return names
    .filter(Boolean)
    .find(name => Object.hasOwn(ACTION_SIGILS, name.toLowerCase()));
}

export function cardSigilIdentity(primaryType, profile)
{
  const action = primaryType.toLowerCase();
  if (!Object.hasOwn(ACTION_SIGILS, action))
  {
    throw new Error(`Unknown primary card type: ${primaryType}`);
  }
  // The authored school keeps Earth and Alteration on distinct marks.
  const school = profile.school || null;
  if (school && !Object.hasOwn(SCHOOL_SIGILS, school))
  {
    throw new Error(`Unknown card school: ${school}`);
  }
  const mirror = mirroredBasicId(action, profile.mirrors);
  const mirrorField = mirror
    ? { mirror }
    : {};
  return Object.freeze(
    {
      action,
      school,
      ...mirrorField,
    },
  );
}
