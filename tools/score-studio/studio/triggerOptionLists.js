// The items an argument of the trigger vocabulary picks from, by its option source: a closed list
// of values, a Studio list (statuses, tags, schools, attributes) or the game's content by id.
import config from './triggerVocabSchema.json' with { type: 'json' };
import { contentBundle } from '../../../src/content/index.js';
import { balance } from '../../../src/content/balance.js';
import { TriggerOptionSources } from '../../../src/model/triggerVocabulary.js';
import { StudioChoiceLists } from './attributeTriggerFields.js';
import { state } from './studioState.js';
import { Capitalise } from './studioCore.js';

const CARD_SOURCE = config.sources.cards;
const CARD_TYPE_SOURCE = config.sources.cardTypes;

function valueItems(values)
{
    return values.map(value => (
        {
            id: value,
            label: Capitalise(value),
        }
    ));
}

function rowsOf(collection)
{
    return Array.isArray(collection)
        ? collection
        : Object.entries(collection ?? {}).map(([id, row]) => (
            {
                id,
                ...row,
            }
        ));
}

function bundleItems(sourceId)
{
    return rowsOf(contentBundle[sourceId]).map(row => (
        {
            id: row.id,
            label: row[config.bundleLabelKey] ?? row.id,
        }
    ));
}

function cardItems()
{
    return state.cards.map(card => (
        {
            id: card.id,
            label: card.name ?? card.id,
        }
    ));
}

function cardTypeItems()
{
    return balance.cardTypes.types.map(type => (
        {
            id: type.id,
            label: type.label ?? Capitalise(type.id),
        }
    ));
}

function closedItems(source)
{
    return valueItems([...new Set([...(source.builtinValues ?? []), ...(source.values ?? [])])]);
}

/** The items for an option source id. attributes() lists the attributes the rule may name. */
export function SourceItemsOf(sourceId, attributes)
{
    const source = TriggerOptionSources()[sourceId];
    const studioList = StudioChoiceLists(attributes)[config.sourceChoices[sourceId]];
    if (studioList)
    {
        return studioList();
    }
    if (sourceId === CARD_SOURCE)
    {
        return cardItems();
    }
    if (sourceId === CARD_TYPE_SOURCE)
    {
        return cardTypeItems();
    }
    if (source?.values)
    {
        return closedItems(source);
    }
    return [
        ...closedItems(source ?? {}),
        ...bundleItems(sourceId),
    ];
}
