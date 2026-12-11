// The card categories the Studio shows: the open Game rules draft when it holds one, else the
// shipped registry, so a category made in Game rules is in the card Type picker at once.
import { shippedBalance } from '../engineAdapter.js';
import config from './liveCardTypes.json' with { type: 'json' };

let liveRegistry = null;

function parsedDraft(raw)
{
    if (!raw)
    {
        return null;
    }
    try
    {
        return raw.trim
            ? JSON.parse(raw)
            : raw;
    }
    catch
    {
        return null;
    }
}

/** The game file the card categories live in. */
export const CARD_TYPES_FILE = config.file;

/** Reads the draft text of the card categories; none or unreadable text means the shipped ones. */
export function ApplyCardTypesDraft(raw)
{
    liveRegistry = parsedDraft(raw);
}

/** The card categories registry: flag defaults and the type rows. */
export function CardTypeRegistry()
{
    return liveRegistry ?? shippedBalance.cardTypes;
}

/** The card category rows, in the order Game rules lists them. */
export function CardTypeRows()
{
    return CardTypeRegistry().types;
}
