// src/model/profileHandSize.js — the hand size a game profile deals: base, attribute, items.

import { ApplyEntityModifiers, MODIFIER_TARGET } from './entityModifiers.js';
import { ItemHandBonus } from './itemHandBonus.js';
import { configuredModule } from './profileModule.js';
import { AttributeHeir, RETIRED_INTELLIGENCE } from './attributeCatalog.js';

function profileHandSize(ctx)
{
    const cards = configuredModule(ctx, 'cards');
    if (!cards)
    {
        return 0;
    }
    const perIncrease = Math.max(1, cards.handPointsPerIncrease || 1);
    const configuredAttribute = cards.handAttribute === undefined
        ? RETIRED_INTELLIGENCE
        : cards.handAttribute;
    const handAttribute = configuredAttribute
        ? AttributeHeir(configuredAttribute, ctx.registries)
        : null;
    const attributeBonus = handAttribute
        ? Math.floor((ctx.attributes?.[handAttribute] || 0) / perIncrease)
        : 0;
    const drawCheck = ctx?.evalPredicate
        ? (pred) => ctx.evalPredicate(pred, { owner: ctx.player })
        : null;
    const baseDraw = Math.floor((cards.handBase ?? 4) + attributeBonus) + ItemHandBonus(ctx);
    return Math.max(
        0,
        Math.trunc(ApplyEntityModifiers(ctx, ctx.player, MODIFIER_TARGET.poolDraw, baseDraw, drawCheck)),
    ); // + a hand-size item property (W25 step 6) and generic pool.draw modifiers
}

export const ProfileHandSize = profileHandSize;
