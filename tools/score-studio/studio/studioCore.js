// The game registries Score Studio scores against, and the helpers every studio module shares.
// Studio card edits override the game's cards through studioRegistries, never the base registries.
import {
    contentBundle,
    contentTemplates,
    EXTENDS_KEY,
    ExtendsResolver,
    featureCatalog,
    shippedScoring,
} from '../../../src/content/index.js';
import { createRegistries } from '../../../src/model/registries.js';
import * as Profile from '../../../src/model/gameProfile.js';
import coreConfig from './studioCore.json' with { type: 'json' };

const HTML_SPECIAL_CHARACTERS = /[&<>"']/g;
const HTML_ENTITIES = coreConfig.htmlEntities;

const profile = Profile.resolveGameProfile(coreConfig.profileId);

function configuredCustomCards()
{
    const cardsConfigured = Profile.gameModule(
        profile,
        coreConfig.cardsModule,
    )?.mode === coreConfig.configuredMode;
    if (!cardsConfigured)
    {
        return [];
    }
    const profileCards = Profile.gameContent(profile, coreConfig.cardsModule) || [];
    return profileCards
        .filter(card => card.id.startsWith(coreConfig.customCardPrefix))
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
export {
    contentBundle,
    contentTemplates,
    EXTENDS_KEY,
    ExtendsResolver,
    featureCatalog,
    shippedScoring,
};
export const {
    ApplyFeatureReplacement,
    BuildActiveFeatureManifest,
    RECONCILE_STATUS,
    ReconcileContentBatch,
    SuggestFeatureReplacements,
} = Profile;
export const configuredCustomCardIds = new Set(configuredCustomCards());
export const registries = Profile.bindGameProfileRegistries(
    createRegistries(Profile.applyGameProfileToContent(contentBundle, profile)),
    profile,
);
export const studioCardOverrides = new Map();
export const studioSystemOverrides = {
    attributes: null,
    derivedStatRules: null,
    attributeRules: null,
    rewards: null,
    progression: null,
    stances: null,
};

export function ApplyStudioAttributeOverrides({ attributes, derivedStatRules, attributeRules } = {})
{
    if (Array.isArray(attributes))
    {
        studioSystemOverrides.attributes = structuredClone(attributes);
    }
    if (derivedStatRules && typeof derivedStatRules === 'object')
    {
        studioSystemOverrides.derivedStatRules = structuredClone(derivedStatRules);
    }
    if (attributeRules && typeof attributeRules === 'object')
    {
        studioSystemOverrides.attributeRules = structuredClone(attributeRules);
    }
}

export function ApplyStudioRewardOverrides(rewardsConfig)
{
    studioSystemOverrides.rewards = rewardsConfig ? structuredClone(rewardsConfig) : null;
}

export function ApplyStudioProgressionOverrides(progressionConfig)
{
    studioSystemOverrides.progression = progressionConfig ? structuredClone(progressionConfig) : null;
}

export function ApplyStudioStanceOverrides(stances)
{
    studioSystemOverrides.stances = Array.isArray(stances)
        ? structuredClone(stances)
        : null;
}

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
    attributes: {
        ...registries.attributes,
        get: id => (studioSystemOverrides.attributes
            ? studioSystemOverrides.attributes.find(entry => entry.id === id)
            : registries.attributes.get(id)),
        has: id => (studioSystemOverrides.attributes
            ? studioSystemOverrides.attributes.some(entry => entry.id === id)
            : registries.attributes.has(id)),
        ids: () => (studioSystemOverrides.attributes
            ? studioSystemOverrides.attributes.map(entry => entry.id)
            : registries.attributes.ids()),
        all: () => (studioSystemOverrides.attributes
            ? studioSystemOverrides.attributes
            : registries.attributes.all()),
    },
    get derivedStatRules()
    {
        return studioSystemOverrides.derivedStatRules || registries.derivedStatRules;
    },
    get attributeRules()
    {
        return studioSystemOverrides.attributeRules || registries.attributeRules;
    },
    get balance()
    {
        if (!studioSystemOverrides.rewards && !studioSystemOverrides.progression)
        {
            return registries.balance;
        }
        return {
            ...registries.balance,
            ...(studioSystemOverrides.rewards
                ? { rewards: studioSystemOverrides.rewards }
                : {}),
            ...(studioSystemOverrides.progression
                ? { levels: studioSystemOverrides.progression }
                : {}),
        };
    },
};
export const UNLOCK_META = {
    gameProfileUnlocks: {
        [profile.id]: {
            completedRunIds: [...coreConfig.unlockedRunIds],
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

// The studio works on the core card pool only; prefixes come from studioCore.json.
export function BuildCardList()
{
    return registries.cards.all()
        .filter((card) => card && card.id && card.name && !card.ruleTemplate
            && (coreConfig.coreCardPrefixes.some(prefix => card.id.startsWith(prefix))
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
