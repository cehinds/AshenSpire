// src/model/validate/customTagTriggers.js — the triggers a custom tag hands to its carriers.
// They use a card trigger's form and checker, so a tag cannot name an event that never fires.

import { CARD_TRIGGER_EXCLUDED_EVENTS } from '../schemas.js';
import { validateTriggers } from './effectGrammar.js';

const TAGS_PATH = 'balance.customTags.tags';

export function CustomTagTriggerProblems(bundle, vctx)
{
    const tags = bundle.balance?.customTags?.tags;
    if (!Array.isArray(tags))
    {
        return;
    }
    tags.forEach((tag) =>
    {
        if (tag?.triggers === undefined)
        {
            return;
        }
        validateTriggers(
            tag.triggers,
            `${TAGS_PATH}.${tag.id}.triggers`,
            vctx,
            CARD_TRIGGER_EXCLUDED_EVENTS,
            true,
        );
    });
}
