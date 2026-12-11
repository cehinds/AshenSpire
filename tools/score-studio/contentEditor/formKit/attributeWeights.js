// `attributeWeights`: one dense number line per attribute of `from`, written as a flat key of the
// entry itself (`rules.stamina.agility`); an emptied line removes the key instead of writing 0.
import { FeatureLinesRenderer } from '../mechanics/featureLineRenderers.js';

const NUMBER_TYPE = 'number';
const NO_HINT = '';

function weightLine(entry, field, row)
{
    const item = entry.item || {};
    const id = entry.value;
    return {
        type: NUMBER_TYPE,
        relativePath: id,
        label: item[field.labelKey] || id,
        hint: item[field.hintKey] || NO_HINT,
        value: row[id],
    };
}

export class AttributeWeightsRenderer extends FeatureLinesRenderer
{
    Lines(field, entryValue, context)
    {
        const row = entryValue ?? {};
        return context.items(field.from).map((entry) => weightLine(entry, field, row));
    }

    LineField(spec)
    {
        return {
            ...super.LineField(spec),
            omitEmpty: true,
        };
    }
}
