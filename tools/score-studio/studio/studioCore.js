// The game registries Score Studio scores against, and the helpers every studio module shares.
// Studio card edits override the game's cards through studioRegistries, never the base registries.
import { contentBundle } from '../../../src/content/index.js';
import { createRegistries } from '../../../src/model/registries.js';
import * as Profile from '../../../src/model/gameProfile.js';

const STUDIO_PROFILE_ID = 'default';
const CARDS_MODULE = 'cards';
const CONFIGURED_MODE = 'configured';
const CUSTOM_CARD_PREFIX = 'custom.';
// Three completed runs unlock everything the reference run can draw.
const UNLOCKED_RUN_IDS = Object.freeze([
    'a',
    'b',
    'c',
]);
const HTML_SPECIAL_CHARACTERS = /[&<>"']/g;
const HTML_ENTITIES = Object.freeze({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
});

const profile = Profile.resolveGameProfile(STUDIO_PROFILE_ID);

function configuredCustomCards()
{
    const cardsConfigured = Profile.gameModule(profile, CARDS_MODULE)?.mode === CONFIGURED_MODE;
    if (!cardsConfigured)
    {
        return [];
    }
    const profileCards = Profile.gameContent(profile, CARDS_MODULE) || [];
    return profileCards
        .filter(card => card.id.startsWith(CUSTOM_CARD_PREFIX))
        .map(card => card.id);
}

function overriddenOrGameCards()
{
    const gameCards = registries.cards
        .all()
        .filter(card => !studioCardOverrides.has(card.id));
    return [
        ...studioCardOverrides.values(),
        ...gameCards,
    ];
}

// Data objects keep their names (tools/code-quality README); they are mutated, never reassigned.
export const configuredCustomCardIds = new Set(configuredCustomCards());
export const registries = Profile.bindGameProfileRegistries(
    createRegistries(Profile.applyGameProfileToContent(contentBundle, profile)),
    profile,
);
export const studioCardOverrides = new Map();
let savedRuntime = registries;
export const studioRegistries = {
    ...registries,
    cards: {
        ...registries.cards,
        get: id => studioCardOverrides.get(id) ?? registries.cards.get(id),
        has: id => studioCardOverrides.has(id) || registries.cards.has(id),
        ids: () => [
            ...new Set([
                ...studioCardOverrides.keys(),
                ...registries.cards.ids(),
            ]),
        ],
        all: overriddenOrGameCards,
    },
};

/** Fresh launches keep their own registries; an in-progress scenario is never replaced. */
export function InstallStudioRuntime(bundle, profileSnapshot)
{
    savedRuntime = Profile.bindGameProfileRegistries(createRegistries({
        ...bundle,
        scripts: contentBundle.scripts,
    }), profileSnapshot);
}

export function CurrentStudioRuntime()
{
    const base = savedRuntime;
    const overrides = new Map([...studioCardOverrides].map(([id, card]) =>
    {
        return [id, structuredClone(card)];
    }));
    return {
        ...base,
        cards: {
            ...base.cards,
            get: id => overrides.get(id) ?? base.cards.get(id),
            has: id => overrides.has(id) || base.cards.has(id),
            ids: () => [...new Set([...overrides.keys(), ...base.cards.ids()])],
            all: () => [
                ...overrides.values(),
                ...base.cards.all().filter(card => !overrides.has(card.id)),
            ],
        },
    };
}
export const UNLOCK_META = {
    gameProfileUnlocks: {
        [profile.id]: {
            completedRunIds: [...UNLOCKED_RUN_IDS],
        },
    },
};

/** A deep copy of a plain value. */
export function Clone(value)
{
    return structuredClone(value);
}

/** Text made safe to place inside HTML markup or an attribute value. */
export function EscapeHtml(text)
{
    return String(text ?? '').replace(
        HTML_SPECIAL_CHARACTERS,
        character => HTML_ENTITIES[character],
    );
}

/** A finite number from any value, or the fallback. */
export function SafeNum(value, fallback = 0)
{
    const number = Number(value);
    return Number.isFinite(number)
        ? number
        : fallback;
}

/** The text with its first letter upper-cased; empty text is returned as it is. */
export function Capitalise(text)
{
    return text
        ? text[0].toUpperCase() + text.slice(1)
        : text;
}

// The studio works on the core card pool only; the body reads nothing beyond these three names.
export function BuildCardList()
{
    return registries.cards.all()
        .filter((card) => card && card.id && card.name && !card.ruleTemplate
            && (card.id.startsWith('core.')
                || card.id.startsWith('subclass.')
                || configuredCustomCardIds.has(card.id)))
        .map((card) => Clone(card))
        .sort((first, second) => first.name.localeCompare(second.name));
}

/** labels[key] when labels holds key itself, else fallback. */
export function OwnLabel(labels, key, fallback)
{
    return Object.hasOwn(labels, key)
        ? labels[key]
        : fallback;
}
