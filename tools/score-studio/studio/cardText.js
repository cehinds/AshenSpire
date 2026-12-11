// Card text and face numbers for the edited card, projected as the game projects it.
// Also its stale {tokens}, the clause Add feature appends, and the number the amount box edits.
import * as Profile from '../../../src/model/gameProfile.js';
import { staticCardTokens } from '../../../src/model/playingCard.js';
import { tokenRe } from '../../../src/model/validate.js';
import {
    AuthoredAmountForFace as AuthoredAmount,
    CardOwnFaceRules,
    FaceAmountFor as FaceAmount,
    StudioOwnTokens,
} from '../faceAmount.js';
import { TextTokenEntry } from '../engineAdapter.js';
import { state } from './studioState.js';
import { Capitalise, EscapeHtml, registries, studioRegistries } from './studioCore.js';
import { RefContextFor } from './cardModel.js';
import { StudioText } from '../studioText.js';

// Studio bookkeeping on a card definition that the game never reads.
const STUDIO_FIELD_PREFIX = '_';
const STUDIO_ONLY_FIELDS = Object.freeze([
    'scoringOverride',
]);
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

const STALE_CHIP_CLASS = 'text-warn-chip';
const TextWarningKey = Object.freeze({
    chip: 'cardsTab.textWarnings.chip',
    chipTip: 'cardsTab.textWarnings.chipTip',
    missingEffect: 'cardsTab.textWarnings.missingEffect',
});

// The gallery tile chip for a card whose text names a token it no longer fills.
export const STALE_TEXT_CHIP = `<span class="${STALE_CHIP_CLASS}" `
    + `title="${EscapeHtml(StudioText(TextWarningKey.chipTip))}">`
    + `${EscapeHtml(StudioText(TextWarningKey.chip))}</span>`;

function authoredFields(def)
{
    const entries = Object.entries(def).filter(
        ([key]) => !key.startsWith(STUDIO_FIELD_PREFIX) && !STUDIO_ONLY_FIELDS.includes(key),
    );
    return Object.fromEntries(entries);
}

// A resource variant for this card would overwrite the edited costs, so it is left out.
function projectionSubject(
    def,
    profile,
    content,
)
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

// The reference run with no hero bonus, shared with the card face so both show one number.
export function CardOwnRulesFor(def)
{
    return CardOwnFaceRules(RefContextFor(def).run);
}

function readOwnTokens(def)
{
    return StudioOwnTokens(
        ProjectEditedCard(def),
        studioRegistries,
        CardOwnRulesFor(def),
    );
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

// The edited card projected the way the game projects profile cards, for renderCard.
export function ProjectEditedCard(def)
{
    // The game draws core cards from the profile's card list, not the registry.
    // So the edited copy is projected from a profile whose card list holds it.
    const profile = RefContextFor(def).run.gameProfile;
    const content = profile?.content;
    if (!content)
    {
        return def;
    }
    const subject = projectionSubject(
        def,
        profile,
        content,
    );
    try
    {
        return Profile.projectGameCard(subject, def.id) || def;
    }
    catch
    {
        return def;
    }
}

// The {tokens} in the card's text that its effects no longer fill (staticCardTokens decides).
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
        tokens = staticCardTokens(
            ProjectEditedCard(def),
            studioRegistries,
            RefContextFor(def).run,
        );
    }
    catch
    {
        return [];
    }
    const mentioned = [...new Set(templateTokens(template))];
    return mentioned.filter(token => isMissingToken(tokens, token) && !TextTokenEntry(token));
}

// The number the card prints for an effect's amount, before the hero's bonus, or null.
export function FaceAmountFor(def, effectIndex)
{
    return FaceAmount(
        def,
        effectIndex,
        readOwnTokens,
    );
}

// The authored amount that prints the wanted number; when rounding skips it, the nearer wins.
export function AuthoredAmountForFace(
    def,
    effectIndex,
    wanted,
)
{
    return AuthoredAmount(
        def,
        effectIndex,
        wanted,
        readOwnTokens,
    );
}

// A token's player name: its status name, else the capitalised token root.
export function TokenLabel(token)
{
    const root = token.split(TOKEN_PATH_SEPARATOR)[0];
    const status = registries.statuses?.has?.(root)
        ? registries.statuses.get(root)
        : null;
    return status?.name || Capitalise(root);
}

// Whether an edited card's text names a token it no longer fills; shipped cards are build-checked.
export function HasStaleText(def)
{
    return Boolean(def._edited || def._custom) && StaleTextTokens(def).length > 0;
}

// One plain sentence per stale token, as the text box lists them.
export function TextWarningLines(def)
{
    return StaleTextTokens(def).map(token =>
        StudioText(TextWarningKey.missingEffect, {
            token,
            label: TokenLabel(token),
        })
    );
}

// Lists each stale token under the text box.
export function RenderTextWarnings(def)
{
    document.getElementById(TEXT_WARNINGS_ID).innerHTML = TextWarningLines(def)
        .map(warningLineHtml)
        .join('');
}

// Appends the plain clause for a new feature when the card text does not mention its token yet.
export function AppendClauseForFeature(
    def,
    kind,
    key,
)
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

// Drops each sentence whose {tokens} are all stale; a sentence naming a live token stays.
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
