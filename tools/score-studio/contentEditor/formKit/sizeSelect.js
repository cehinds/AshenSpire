// `sizeSelect`: a text size picked from the standard sizes or typed in. It stores one number in
// the project unit (pt or px), or blank for none; a mixed value shows the field's placeholder.
import { KeyName } from '../../studio/kit/dom.js';
import { RulesInForce } from '../../engineAdapter.js';
import { SearchSelectRenderer } from './searchSelect.js';
import { FillWords } from './searchSelectModel.js';
import words from './sizeSelect.json' with { type: 'json' };

const FIRST = 0;
const NUMBER = new RegExp(words.numberPattern);

function sizeLabel(size)
{
    const { unit } = RulesInForce().sizeUnits;

    return FillWords(words.unitTemplate, {
        [words.tokens.size]: size,
        [words.tokens.unit]: unit,
    });
}

function sizeOptions(value)
{
    const { standard } = RulesInForce().sizeUnits;
    const sizes = standard.includes(Number(value)) || value === undefined || value === ''
        ? standard
        : [...standard, Number(value)].sort((left, right) => left - right);

    return sizes.map((size) => ({
        id: String(size),
        label: sizeLabel(size),
        hint: '',
    }));
}

export class SizeSelectRenderer extends SearchSelectRenderer
{
    Model(field, value, context)
    {
        const shown = {
            ...field,
            options: sizeOptions(value),
            offLabel: field.placeholder ?? field.offLabel,
        };
        const model = super.Model(shown, value, context);
        const { write } = model;
        model.write = (next) => write(next.length
            ? [String(Number(next[FIRST]))]
            : []);
        model.chosen = value === undefined || value === ''
            ? []
            : [String(Number(value))];

        return model;
    }

    SourceOptions(field)
    {
        return field.options;
    }

    OnKey(event, model, session, list)
    {
        const typed = String(session.query).trim();
        const noRow = !model.shown?.[session.active];
        if (event.key === KeyName.Enter && noRow && NUMBER.test(typed))
        {
            event.preventDefault();
            session.open = false;
            model.write([typed]);

            return;
        }
        super.OnKey(event, model, session, list);
    }
}
