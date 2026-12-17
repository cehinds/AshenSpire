// The plain message for one `extends` problem (src/config/extendsMerge.js), filled from its
// JSON `messages` table. It lives in the model because the filler does.
import { FillTemplate } from './textTemplate.js';

const CHAIN_SEPARATOR = ' > ';

// One problem as the plain message its JSON `messages` table gives for its code.
export function ExtendsMessage(found, messages)
{
    const template = messages[found.code] ?? found.code;
    return FillTemplate(template, {
        id: found.id,
        template: found.template,
        chain: found.chain.join(CHAIN_SEPARATOR),
    });
}
