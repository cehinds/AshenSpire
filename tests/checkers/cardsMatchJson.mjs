// tests/checkers/cardsMatchJson.mjs — each card the game resolves has the JSON card's numbers.
// Base and upgraded faces are built by the engine's resolveCard and compared field by field.

import { isDeepStrictEqual } from 'node:util';
import { resolveCard } from '../../src/model/registries.js';
import { rampParts } from '../../src/model/cardRamp.js';
import { GateBlockBreakFace } from '../../src/model/blockBreakFace.js';
import { GameRegistries } from './gameRegistries.mjs';
import { SingleData } from './load.mjs';

const CARDS_CONFIG = 'cards';
const GAME_CONFIG = 'game';
const EFFECTS_FIELD = 'effects';
const NAME_SEPARATOR = ' › ';
const MISSING_DETAIL = 'the game registries have no card with this id';

const Faces = Object.freeze({
    base: false,
    upgraded: true,
});

// The JSON face: an upgraded card is its base with its `upgrade` block merged over it.
function jsonFace(card, upgraded)
{
    if (!upgraded)
    {
        return card;
    }
    return {
        ...card,
        ...card.upgrade,
    };
}

// A ramp matches when the engine's growth per use and scope are the ones the JSON sets.
function rampMatches(parts, ramp)
{
    return parts.perUse === ramp.per && parts.scope === ramp.scope;
}

// A ramped effect's amount is the engine's growth formula; its base, growth and scope are compared.
function rampedEffects(gameCard, face)
{
    const ramp = face.ramp;
    const parts = ramp
        ? rampParts(gameCard, ramp.stat)
        : null;
    if (!parts || !rampMatches(parts, ramp))
    {
        return gameCard.effects;
    }
    const index = gameCard.effects.findIndex(effect => effect.op === ramp.stat);
    return gameCard.effects.map((effect, position) =>
        position !== index
            ? effect
            : {
                ...effect,
                amount: parts.base,
            }
    );
}

function gameValue(
    gameCard,
    face,
    field,
)
{
    return field === EFFECTS_FIELD
        ? rampedEffects(gameCard, face)
        : gameCard[field];
}

function fieldResult(
    name,
    gameCard,
    face,
    field,
)
{
    const actual = gameValue(
        gameCard,
        face,
        field,
    );
    const expected = face[field];
    return {
        name,
        ok: isDeepStrictEqual(actual, expected),
        detail: `game ${JSON.stringify(actual)}, JSON ${JSON.stringify(expected)}`,
    };
}

function faceResults(
    registries,
    card,
    faceName,
    fields,
)
{
    const upgraded = Faces[faceName];
    const prefix = `${card.id}${NAME_SEPARATOR}${faceName}${NAME_SEPARATOR}`;
    if (!registries.cards.has(card.id))
    {
        return fields.map(field => ({
            name: `${prefix}${field}`,
            ok: false,
            detail: MISSING_DETAIL,
        }));
    }
    const gameCard = resolveCard(registries, {
        cardId: card.id,
        upgraded,
    });
    // The JSON face as the game's rules show it: no Block break while the break is off.
    const face = GateBlockBreakFace(jsonFace(card, upgraded), registries);
    return fields.map(field =>
        fieldResult(
            `${prefix}${field}`,
            gameCard,
            face,
            field,
        )
    );
}

function selectedCards(cards, classes)
{
    return Array.isArray(classes)
        ? cards.filter(card => classes.includes(card.class))
        : cards;
}

export function Check({ configs, criteria })
{
    if (!Array.isArray(criteria.fields) || !criteria.fields.length)
    {
        throw new Error('criteria.fields must list the card fields to compare');
    }
    const registries = GameRegistries(configs, GAME_CONFIG);
    const cards = selectedCards(SingleData(configs, CARDS_CONFIG), criteria.classes);
    return cards.flatMap(card =>
        Object.keys(Faces)
            .flatMap(faceName =>
                faceResults(
                    registries,
                    card,
                    faceName,
                    criteria.fields,
                )
            )
    );
}
