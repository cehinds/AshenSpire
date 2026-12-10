// The IF and DO fields of the rule builder that pick from a finite set (school, status, card tag,
// attribute), plus the extra number limits. Lists are read when a row is drawn, so new tags and
// statuses show at once.
import config from './attributeTriggerFields.json' with { type: 'json' };
import { SCHOOLS } from '../../../src/model/cardGenerator.js';
import { ActiveStatusChoices } from './activeTags.js';
import { ActiveCustomTags } from '../../../src/model/customTags.js';
import { TagCounts } from './tagListModel.js';
import { state } from './studioState.js';
import { Capitalise } from './studioCore.js';
import { SystemsText } from './kit/systemsText.js';

const ZERO = 0;

function choice(id, label, meta)
{
    return {
        id,
        label,
        meta,
    };
}

function tagChoices()
{
    return TagCounts(state.cards, ActiveCustomTags().tags).map(entry => choice(
        entry.id,
        entry.id,
        SystemsText(
            [config.textPath, config.countName].join(config.pathJoin),
            { count: entry.count },
        ),
    ));
}

/** The Studio-fed choice lists by name: school, status, tag and attribute. */
export function StudioChoiceLists(attributes)
{
    return {
        [config.choices.school]: () => SCHOOLS.map(id => choice(id, Capitalise(id))),
        [config.choices.status]: () => ActiveStatusChoices()
            .map(status => choice(status.id, status.label)),
        [config.choices.tag]: tagChoices,
        [config.choices.attribute]: () => attributes().map(attr => choice(attr.id, attr.label)),
    };
}

function labelOf(spec, tokens)
{
    return SystemsText([config.textPath, spec.textName].join(config.pathJoin), tokens);
}

function numberBounds(spec, bounds)
{
    return spec.type === config.types.number
        ? {
            min: ZERO,
            max: bounds[spec.scale],
        }
        : {};
}

function fieldOf(spec, context)
{
    const lists = StudioChoiceLists(context.attributes);
    return {
        key: spec.key,
        label: labelOf(spec, { short: context.shortLabel }),
        type: spec.type,
        ...numberBounds(spec, context.bounds),
        ...(spec.choices ? { options: lists[spec.choices] } : {}),
        ...(spec.allowCreate ? { allowCreate: spec.allowCreate } : {}),
        ...(spec.ops ? { ops: spec.ops } : {}),
    };
}

/** The IF fields past the first two. context: { shortLabel, attributes(), bounds }. */
export function ExtraIfFields(context)
{
    return config.ifFields.map(spec => fieldOf(spec, context));
}

/** The DO fields that depend on the action (a status to apply, an attribute to change). */
export function ExtraDoFields(context)
{
    return config.doFields.map(spec => fieldOf(spec, context));
}
