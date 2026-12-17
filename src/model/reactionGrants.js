// Carrier-granted reaction eligibility: a relic, gear piece or class sheet lists reactionGrants[]
// ({ cards, if }) and a hand card they match plays as a reaction like a trait:reaction card.
import { CollectCarrierField, REACTION_GRANTS } from './entityModifiers.js';

const GRANTS = REACTION_GRANTS;

/** The reactionGrants[] an entity and its mounted carriers hold. */
export function CollectReactionGrants(ctx, entity)
{
    return CollectCarrierField(ctx, entity, GRANTS.field);
}

function cardContext(entity, def)
{
    return {
        owner: entity,
        card: {
            type: def?.type,
            tags: def?.cardTags || def?.tags || [],
            authoredTags: def?.authoredTags,
            derivedTags: def?.derivedTags,
        },
    };
}

function grantApplies(ctx, entity, def, grant)
{
    const cards = grant?.[GRANTS.cardsKey];
    if (!cards)
    {
        return false;
    }
    const condition = grant[GRANTS.conditionKey];
    if (condition && !ctx.evalPredicate(condition, { owner: entity }))
    {
        return false;
    }
    return ctx.evalPredicate(cards, cardContext(entity, def));
}

/** Whether a mounted carrier lets `entity` play card `def` as a reaction right now. */
export function CardGrantedReaction(ctx, entity, def)
{
    const grants = CollectReactionGrants(ctx, entity);
    if (!grants.length)
    {
        return false;
    }
    if (!ctx?.evalPredicate)
    {
        throw new Error(GRANTS.noEvaluatorMessage);
    }
    return grants.some((grant) => grantApplies(ctx, entity, def, grant));
}

function tagIdsOf(def)
{
    const tags = def?.cardTags || def?.tags || [];
    return tags.map((tag) => tag?.id ?? tag);
}

/** A reaction card: tagged trait:reaction, or granted by a mounted carrier. */
export function CardIsReaction(ctx, entity, def)
{
    return tagIdsOf(def).includes(GRANTS.reactionTag) || CardGrantedReaction(ctx, entity, def);
}
