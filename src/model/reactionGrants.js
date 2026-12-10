// Carrier-granted reaction eligibility: a relic, gear piece or class sheet lists reactionGrants[]
// ({ cards, if }) and a hand card they match plays as a reaction like a trait:reaction card.
import { CollectCarrierField, REACTION_GRANTS as GRANTS } from './entityModifiers.js';

const NO_EVALUATOR = 'reactionGrants need ctx.evalPredicate';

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
    if (typeof ctx?.evalPredicate !== 'function')
    {
        throw new Error(NO_EVALUATOR);
    }
    return grants.some((grant) => grantApplies(ctx, entity, def, grant));
}

function tagIdsOf(def)
{
    const tags = def?.cardTags || def?.tags || [];
    return tags.map((tag) => (typeof tag === 'string' ? tag : tag?.id));
}

/** A reaction card: tagged trait:reaction, or granted by a mounted carrier. */
export function CardIsReaction(ctx, entity, def)
{
    return tagIdsOf(def).includes(GRANTS.reactionTag) || CardGrantedReaction(ctx, entity, def);
}
