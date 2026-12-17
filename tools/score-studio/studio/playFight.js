// The game address that opens straight in a fight with the deployed deck, and which class it uses.
import fightConfig from './playFight.json' with { type: 'json' };

const QUERY_START = 0;

function withoutQuery(baseUrl)
{
    const cut = [fightConfig.queryJoin, fightConfig.hashJoin]
        .map((mark) => baseUrl.indexOf(mark))
        .filter((index) => index >= QUERY_START);
    return cut.length
        ? baseUrl.slice(QUERY_START, Math.min(...cut))
        : baseUrl;
}

/** The game address for a fight as `classId`: the fight entry's params after the base page. */
export function FightUrl(baseUrl, classId, config = fightConfig)
{
    const params = new URLSearchParams(config.params);
    if (classId)
    {
        params.set(config.classParam, classId);
    }
    return `${withoutQuery(baseUrl)}${config.queryJoin}${params.toString()}`;
}

/** The class of the first deployed deck that names one, else `fallbackClassId`. */
export function DeployedFightClass(
    deployedLists,
    customDecks,
    fallbackClassId,
    config = fightConfig,
)
{
    const deckEntries = deployedLists.filter((entry) => entry.kind === config.deckKind);
    for (const entry of deckEntries)
    {
        const deck = customDecks.find((candidate) => candidate.id === entry.id);
        if (deck?.assignedClassId)
        {
            return deck.assignedClassId;
        }
    }
    return fallbackClassId;
}
