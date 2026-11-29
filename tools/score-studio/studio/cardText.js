// Card text and face numbers: the edited card as the game projects it, {tokens} in its text that no
// longer resolve, the clause Add feature appends, and the printed number the amount box edits.
import * as Profile from '../../../src/model/gameProfile.js';
import { staticCardTokens } from '../../../src/model/playingCard.js';
import { computeTokenBindings, tokenRe } from '../../../src/model/validate.js';
import { state } from './studioState.js';
import { Capitalise, Clone, EscapeHtml, registries, studioRegistries } from './studioCore.js';
import { RefContextFor } from './cardModel.js';

// Studio bookkeeping on a card definition that the game never reads.
const STUDIO_ONLY_FIELDS = Object.freeze([
    '_edited',
    '_custom',
    '_generated',
    '_cpMiss',
    'scoringOverride',
    '_autoName',
    '_autoNameCore',
    '_autoNameBudget',
]);
// The largest authored amount the face-number search tries.
const FACE_AMOUNT_SEARCH_MAX = 999;
const AMOUNT_FIELD = 'amount';
const TOKEN_OPEN = '{';
const TOKEN_PATH_SEPARATOR = '.';
const SENTENCE_BREAK = /(?<=[.!?])\s+/;
const TEXT_WARNINGS_ID = 'text-warnings';
const FeatureKind = Object.freeze({
    status: 'status',
    effect: 'effect',
});
const SELF_TARGET = 'self';
// Plain clauses Add feature appends when the card text does not mention the new token yet.
const STATUS_CLAUSES = Object.freeze({
    barrier: 'Gain {barrier} Poise.',
    ward: 'Gain {ward} Ward.',
});
const EFFECT_CLAUSES = Object.freeze({
    damage: 'Deal {damage} damage.',
    block: 'Gain {block} Block.',
    gainBarrier: 'Gain {gainBarrier} Poise.',
    restorePoise: 'Restore {restorePoise} Poise.',
    poiseDamage: 'Deal {poiseDamage} Poise damage.',
    draw: 'Draw {draw}.',
});
const StatusVerb = Object.freeze({
    self: 'Gain',
    enemy: 'Apply',
});

// The gallery tile chip for a card whose text names a token it no longer fills.
export const STALE_TEXT_CHIP = '<span class="text-warn-chip" '
    + 'title="Card text has a {token} with no matching effect">⚠ text</span>';

function authoredFields(def)
{
    const entries = Object.entries(def).filter(([key]) => !STUDIO_ONLY_FIELDS.includes(key));
    return Object.fromEntries(entries);
}

// A resource variant for this card would overwrite the edited costs, so it is left out.
function projectionSubject(def, profile, content)
{
    const { [def.id]: _shippedVariants, ...otherVariants } = content.resourceVariants || {};
    return {
        gameProfile: {
            ...profile,
            content: {
                ...content,
                cards: [authoredFields(def)],
                resourceVariants: otherVariants,
            },
        },
    };
}

function isMissingToken(tokens, token)
{
    return tokens[token] === undefined || tokens[token] === null;
}

function templateTokens(text)
{
    return [...text.matchAll(tokenRe())].map(match => match[1]);
}

// The reference run with no hero bonus: no attributes, no always-on gear.
function cardOwnFaceRules(def)
{
    return {
        ...RefContextFor(def).run,
        faceAttributes: {},
        gearRules: [],
    };
}

function faceAmountAt(def, effectIndex, amount)
{
    const trial = Clone(def);
    trial.effects[effectIndex].amount = amount;
    return FaceAmountFor(trial, effectIndex);
}

// Binary search for the smallest authored amount whose print reaches the wanted number.
function lowestAmountReaching(def, effectIndex, wanted)
{
    let low = 0;
    let high = FACE_AMOUNT_SEARCH_MAX;
    while (low < high)
    {
        const middle = Math.floor((low + high) / 2);
        if (faceAmountAt(def, effectIndex, middle) >= wanted)
        {
            high = middle;
        }
        else
        {
            low = middle + 1;
        }
    }
    return low;
}

function statusClause(key)
{
    if (Object.hasOwn(STATUS_CLAUSES, key))
    {
        return {
            token: key,
            clause: STATUS_CLAUSES[key],
        };
    }
    const self = state.scoring.statuses?.[key]?.target === SELF_TARGET;
    const verb = self
        ? StatusVerb.self
        : StatusVerb.enemy;
    return {
        token: key,
        clause: `${verb} {${key}} ${TokenLabel(key)}.`,
    };
}

function clauseForNewFeature(kind, key)
{
    if (kind === FeatureKind.status)
    {
        return statusClause(key);
    }
    if (kind === FeatureKind.effect && Object.hasOwn(EFFECT_CLAUSES, key))
    {
        return {
            token: key,
            clause: EFFECT_CLAUSES[key],
        };
    }
    return null;
}

function warningLineHtml(line)
{
    return `<div>${EscapeHtml(line)}</div>`;
}

/** The edited card projected the way the game projects profile cards, for renderCard. */
export function ProjectEditedCard(def)
{
    // The game draws core cards from the profile's card list, not the registry, so the edited copy
    // is projected from a profile whose card list holds it.
    const profile = RefContextFor(def).run.gameProfile;
    const content = profile?.content;
    if (!content)
    {
        return def;
    }
    try
    {
        return Profile.projectGameCard(projectionSubject(def, profile, content), def.id) || def;
    }
    catch
    {
        return def;
    }
}

/** The {tokens} in the card's text that its effects no longer fill (staticCardTokens decides). */
export function StaleTextTokens(def)
{
    const template = def.textTemplate || '';
    if (!template.includes(TOKEN_OPEN))
    {
        return [];
    }
    let tokens;
    try
    {
        tokens = staticCardTokens(ProjectEditedCard(def), studioRegistries, RefContextFor(def).run);
    }
    catch
    {
        return [];
    }
    const mentioned = [...new Set(templateTokens(template))];
    return mentioned.filter(token => isMissingToken(tokens, token));
}

/** The number the card prints for an effect's amount, before the hero's bonus, or null. */
export function FaceAmountFor(def, effectIndex)
{
    const binding = computeTokenBindings(def.effects || [])
        .find(entry => entry.index === effectIndex && entry.field === AMOUNT_FIELD);
    if (!binding)
    {
        return null;
    }
    try
    {
        const tokens = staticCardTokens(
            ProjectEditedCard(def),
            studioRegistries,
            cardOwnFaceRules(def),
        );
        const value = tokens[binding.token];
        return Number.isFinite(value)
            ? value
            : null;
    }
    catch
    {
        return null;
    }
}

/** The authored amount that prints the wanted number; when rounding skips it, the nearer wins. */
export function AuthoredAmountForFace(def, effectIndex, wanted)
{
    if (faceAmountAt(def, effectIndex, wanted) === null)
    {
        return wanted;
    }
    if (faceAmountAt(def, effectIndex, FACE_AMOUNT_SEARCH_MAX) < wanted)
    {
        return FACE_AMOUNT_SEARCH_MAX;
    }
    const low = lowestAmountReaching(def, effectIndex, wanted);
    if (low === 0)
    {
        return low;
    }
    const above = faceAmountAt(def, effectIndex, low);
    const below = faceAmountAt(def, effectIndex, low - 1);
    return wanted - below < above - wanted
        ? low - 1
        : low;
}

/** A token's player name: its status name, else the capitalised token root. */
export function TokenLabel(token)
{
    const root = token.split(TOKEN_PATH_SEPARATOR)[0];
    const status = registries.statuses?.has?.(root)
        ? registries.statuses.get(root)
        : null;
    return status?.name || Capitalise(root);
}

/** Whether an edited card's text names a token it no longer fills; shipped cards are build-checked. */
export function HasStaleText(def)
{
    return Boolean(def._edited || def._custom) && StaleTextTokens(def).length > 0;
}

/** Lists each stale token under the text box. */
export function RenderTextWarnings(def)
{
    const warnings = StaleTextTokens(def).map(token =>
        `Card text mentions {${token}}, but the card has no ${TokenLabel(token)} effect.`
    );
    document.getElementById(TEXT_WARNINGS_ID).innerHTML = warnings.map(warningLineHtml).join('');
}

/** Appends the plain clause for a new feature when the card text does not mention its token yet. */
export function AppendClauseForFeature(def, kind, key)
{
    const addition = clauseForNewFeature(kind, key);
    if (!addition)
    {
        return;
    }
    const template = def.textTemplate || '';
    if (template.includes(`{${addition.token}}`))
    {
        return;
    }
    def.textTemplate = `${template.trim()} ${addition.clause}`.trim();
}

/** Drops each sentence whose {tokens} are all stale; a sentence naming a live token stays. */
export function DropStaleTextClauses(def)
{
    const stale = new Set(StaleTextTokens(def));
    if (!stale.size)
    {
        return;
    }
    const sentences = (def.textTemplate || '').split(SENTENCE_BREAK);
    const kept = sentences.filter(sentence =>
    {
        const tokens = templateTokens(sentence);
        return !tokens.length || tokens.some(token => !stale.has(token));
    });
    def.textTemplate = kept.join(' ').trim();
}
