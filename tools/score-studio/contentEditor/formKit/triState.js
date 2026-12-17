// A yes, no or any choice for a condition: yes writes true, no writes false, any removes the key.
import { El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';
import { DomTag } from '../../studio/kit/dom.js';
import config from './triState.json' with { type: 'json' };

const { words } = config;
const ANY_VALUE = config.any;
const YES_VALUE = config.yes;
const NO_VALUE = config.no;

function shownValue(value)
{
    if (value === true)
    {
        return YES_VALUE;
    }
    return value === false
        ? NO_VALUE
        : ANY_VALUE;
}

function storedValue(shown)
{
    if (shown === ANY_VALUE)
    {
        return undefined;
    }
    return shown === YES_VALUE;
}

export class TriStateRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const kit = context.kit;
        const options = [
            Option(KitText(kit, words.any), ANY_VALUE),
            Option(KitText(kit, words.yes), YES_VALUE),
            Option(KitText(kit, words.no), NO_VALUE),
        ];
        const select = El(
            DomTag.Select,
            {
                className: this.classes.control,
                on: {
                    change: () => context.onChange(storedValue(select.value)),
                },
            },
            options,
        );
        select.value = shownValue(value);
        return select;
    }
}
